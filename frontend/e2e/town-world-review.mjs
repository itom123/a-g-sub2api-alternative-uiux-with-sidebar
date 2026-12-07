/** Real viewer/CSP review with synthetic saves, separate from the page tests' stub viewer: overview, close-up (crisp 2px pixel art), pause, export, lifecycle, weather, and reading a picked building and the town's ledger. */
import { chromium } from '@playwright/test'
import { createServer } from 'node:http'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { resolve, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
const directory = resolve(process.argv[2])
const publicRoot = fileURLToPath(new URL('../public/', import.meta.url))
const failures = [], results = []
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost')
    response.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self' blob:")
    if (url.pathname === '/favicon.ico') { response.statusCode = 204; response.end() }
    else if (url.pathname === '/') {
      response.setHeader('Content-Type', 'text/html')
      response.end('<!doctype html><html><head><link rel="stylesheet" href="/review.css"></head><body><div id="town"></div><script type="module" src="/review.js"></script></body></html>')
    } else if (url.pathname === '/review.css') {
      response.setHeader('Content-Type', 'text/css'); response.end('html,body{margin:0;width:100%;height:100%;overflow:hidden}#town{position:relative;width:100%;height:100%}')
    } else if (url.pathname === '/review.js') {
      response.setHeader('Content-Type', 'text/javascript')
      response.end(`import{mountTown}from'/town-viewer/viewer.js';const p=new URLSearchParams(location.search);const theme=p.get('theme')||'light';document.body.style.background=theme==='dark'?'#000':'#f5f5f2';const save=await(await fetch('/save/'+p.get('points'))).text();try{window.viewer=await mountTown(document.querySelector('#town'),{save,theme,locale:'zh',speed:0,weather:{day:20794,month:12,sky:p.get('sky')||'clear',spell:null,typhoon:false},onReady(){window.ready=true},onInspect(r){window.inspected=r;window.inspections=(window.inspections||0)+1},onError(e){window.failure=String(e.stack||e)}})}catch(e){window.failure=String(e.stack||e)}`)
    } else if (/^\/save\/\d+$/.test(url.pathname)) {
      response.setHeader('Content-Type', 'application/json'); response.end(await readFile(resolve(directory, `town-${url.pathname.split('/').at(-1)}.json`)))
    } else {
      const path = resolve(publicRoot, '.' + url.pathname)
      if (!path.startsWith(resolve(publicRoot) + (process.platform === 'win32' ? '\\' : '/'))) throw new Error('Invalid path')
      response.setHeader('Content-Type', extname(path) === '.js' ? 'text/javascript' : 'application/octet-stream')
      response.end(await readFile(path))
    }
  } catch (error) { response.statusCode = 404; response.end('Not found') }
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const port = server.address().port
const browser = await chromium.launch({ channel: process.env.PORTAL_CHROME_CHANNEL || 'chrome', headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] })
await mkdir(directory, { recursive: true })
try {
  for (const [width,height] of (process.env.TOWN_QUICK ? [[1440,900]] : [[1440,900],[390,700]])) for (const theme of ['light','dark']) for (const points of (process.env.TOWN_POINTS ? process.env.TOWN_POINTS.split(',').map(Number) : process.env.TOWN_QUICK ? [26] : [26,260,2600,26000])) {
    const page = await browser.newPage({ viewport: { width,height }, deviceScaleFactor: 1, bypassCSP: false, reducedMotion: 'reduce' })
    const errors = []; page.on('pageerror',e => errors.push(e.stack || String(e)))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());else if(/shader|program|ERROR:/.test(m.text()))console.log(m.type(),m.text())})
    await page.goto(`http://127.0.0.1:${port}/?points=${points}&theme=${theme}&sky=rain&renderer=${process.env.TOWN_RENDERER || 'auto'}`)
    await page.waitForFunction(() => window.ready || window.failure, null, { timeout: 60000 })
    const failure = await page.evaluate(() => window.failure || null)
    if (failure || errors.length) failures.push({ width,theme,points,failure,errors })
    await page.waitForTimeout(700)
    const file = resolve(directory, `town-${points}-${theme}-${width}.png`)
    const first = await page.screenshot({ path: file })
    await page.waitForTimeout(150)
    const paused = first.equals(await page.screenshot())
    let exported = null, frameMs = null, lifecycle = null
    if (points === 26) {
      const bytes = await page.evaluate(async () => Array.from(new Uint8Array(await (await window.viewer.picture(1200,630,'image/png',1,'overview')).arrayBuffer())))
      exported = resolve(directory,`export-${theme}-${width}.png`)
      await writeFile(exported,Buffer.from(bytes))
      if (!process.env.TOWN_QUICK) {
        await page.evaluate(()=>window.viewer.setWeather({sky:'clear',month:6}))
        await page.waitForTimeout(150)
        const baseline=await page.screenshot()
        await page.evaluate(async()=>{
          const save=await(await fetch('/save/26')).json()
          save.agDevelopment={points:26000,waterworks:8,power:5,industry:1,protection:.7}
          window.viewer.setSave(JSON.stringify(save))
        })
        await page.waitForTimeout(150)
        const developed=await page.screenshot({path:resolve(directory,`infrastructure-${theme}-${width}.png`)})
        const changed=!baseline.equals(developed)
        await page.evaluate(()=>window.viewer.zoomIn())
        await page.waitForTimeout(150)
        const cameraChanged=!developed.equals(await page.screenshot())
        const weather={}
        for(const sky of ['clear','cloudy','rain','downpour','gale','snow','frost','heat','drought','flood']){
          await page.evaluate(sky=>window.viewer.setWeather({sky:sky==='drought'||sky==='flood'?'clear':sky,spell:sky==='drought'||sky==='flood'?sky:null,month:sky==='snow'||sky==='frost'?1:7,typhoon:sky==='gale'}),sky)
          await page.waitForTimeout(80)
          const shot=await page.screenshot({path:resolve(directory,`weather-${sky}-${theme}-${width}.png`)})
          weather[sky]=createHash('sha256').update(shot).digest('hex')
        }
        lifecycle={changed,cameraChanged,weather}
        if(!changed||!cameraChanged||weather.rain===weather.downpour||weather.clear===weather.snow)failures.push({width,theme,points,error:'lifecycle/weather did not visibly update',lifecycle})
      }
    }
    if (points === 26000) frameMs = await page.evaluate(async () => {
      window.viewer.setSpeed(1)
      // Warm moving geometry and GPU pipelines before steady-state frame timing.
      await new Promise(resolve=>setTimeout(resolve,1500))
      const frames=[];let previous=performance.now()
      for(let i=0;i<30;i++){await new Promise(requestAnimationFrame);const now=performance.now();frames.push(now-previous);previous=now}
      window.viewer.setSpeed(0)
      return { mean:frames.reduce((a,b)=>a+b,0)/frames.length,p50:[...frames].sort((a,b)=>a-b)[15],p95:[...frames].sort((a,b)=>a-b)[28] }
    })
    // Close-up: the street at nearly the closest zoom, where people, tools and loads are legible pixel art.
    await page.evaluate(() => { const c = window.viewer.camera(); window.viewer.zoomBy((c.maxZoom * 0.85) / c.zoom) })
    await page.waitForTimeout(250)
    const close = await page.screenshot({ path: resolve(directory, `town-${points}-${theme}-${width}-close.png`) })
    // Pixel art: the scene is drawn in texels of 2 CSS pixels, so aligned 2x2 blocks are one colour.
    const pixelGrid = await page.evaluate(async (b64) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode()
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
      const g = c.getContext('2d'); g.drawImage(img, 0, 0)
      const d = g.getImageData(0, 0, c.width, c.height).data
      let seed = 12345, same = 0, total = 0
      const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
      for (let i = 0; i < 4000; i++) {
        const x = 2 * Math.floor(rand() * (c.width / 2 - 1)), y = 2 * Math.floor(rand() * (c.height / 2 - 1))
        const at = (xx, yy) => (yy * c.width + xx) * 4, a = at(x, y)
        let ok = true
        for (const [dx, dy] of [[1, 0], [0, 1], [1, 1]]) { const b = at(x + dx, y + dy); for (let k = 0; k < 3; k++) if (Math.abs(d[a + k] - d[b + k]) > 3) ok = false }
        total++; if (ok) same++
      }
      return same / total
    }, close.toString('base64'))
    if (pixelGrid < 0.9) failures.push({width,theme,points,error:'close-up is not crisp pixel art',pixelGrid})
    if (close.equals(first)) failures.push({width,theme,points,error:'close-up did not change the view'})
    await page.evaluate(() => window.viewer.overview())
    // Site states as AG's server would report them (synthetic here): the picture changes where reported, and
    // an empty report brings back exactly the picture before.
    let sites = null
    if (points === 2600 || process.env.TOWN_QUICK) {
      await page.waitForTimeout(150)
      const before = await page.screenshot()
      sites = await page.evaluate(async () => {
        const save = await (await fetch('/save/' + new URLSearchParams(location.search).get('points'))).json()
        const buildings = save.world.entities.filter((e) => e.components['Town/Building'] && !e.components['Town/TownHall']).map((e) => e.id)
        const homes = save.world.entities.filter((e) => e.components['Town/House']).map((e) => e.id)
        const looks = ['repair', 'stopped', 'idle', 'working']
        const report = {
          sites: [
            ...buildings.slice(0, 8).map((entity, i) => ({ entity, look: { state: looks[i % 4], water: i % 2 ? 0.75 : 0.25, wet: 1, snow: i % 3 ? 0 : 1, pumping: i % 4 === 3, repair: 0.5 } })),
            ...homes.slice(0, 30).map((entity) => ({ entity, look: { state: 'working', water: 0, wet: 0.5, snow: 1 } })),
          ],
          works: Object.fromEntries(window.viewer.policy().works.map((w) => [w.kind, { state: 'working', water: 0.75, wet: 0.5, snow: 0, pumping: true }])),
        }
        window.viewer.setSiteLooks(report)
        return { buildings: report.sites.length, works: Object.keys(report.works).length }
      })
      await page.waitForTimeout(250)
      const reported = await page.screenshot({ path: resolve(directory, `sites-${points}-${theme}-${width}.png`) })
      await page.evaluate(() => window.viewer.setSiteLooks({}))
      await page.waitForTimeout(250)
      const cleared = await page.screenshot()
      // Compared in the page (PNG decoded through an image): differing pixels, and by how much at most. A
      // rebuilt mesh may round a few pixels differently by a level or two of 255; that is the same picture.
      const compare = (x, y) => page.evaluate(async ([a, b]) => {
        const read = async (b64) => { const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, c.width, c.height).data }
        const p = await read(a), q = await read(b)
        let pixels = 0, most = 0
        for (let i = 0; i < p.length; i += 4) { const m = Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2])); if (m) { pixels++; most = Math.max(most, m) } }
        return { pixels, most }
      }, [x.toString('base64'), y.toString('base64')])
      sites.shown = await compare(before, reported)
      sites.cleared = await compare(before, cleared)
      sites.changed = sites.shown.pixels > 500
      sites.restored = sites.cleared.pixels < 64 && sites.cleared.most <= 8
      if (!sites.changed) failures.push({ width, theme, points, error: 'reported site states did not show', sites })
      if (!sites.restored) failures.push({ width, theme, points, error: 'clearing the report did not bring back the picture before', sites })
    }
    // Reading the town: the hall picked through the API reads as the hall, the ledger counts what the engine's census does,
    // and a real tap in the middle of the town picks what is there (or nothing) through the renderer's own picking.
    let inspect = null
    if (points === 260 || process.env.TOWN_QUICK) {
      inspect = await page.evaluate(async () => {
        const save = await (await fetch('/save/' + new URLSearchParams(location.search).get('points'))).json()
        const hall = save.world.entities.find((e) => e.components['Town/TownHall'])
        const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
        window.viewer.select(hall.id)
        await frames()
        const picked = window.inspected
        const ledger = window.viewer.ledger()
        const census = save.world.resources['Town/Census']
        return { picked: picked && { type: picked.type, hall: picked.hall, kind: picked.kind, status: picked.status }, homes: ledger.homes, censusHomes: census.homes, people: ledger.people.total, censusPeople: census.settlers + census.citizens, policy: window.viewer.policy().id }
      })
      await page.waitForTimeout(150)
      inspect.file = resolve(directory, `inspect-${points}-${theme}-${width}.png`)
      await page.screenshot({ path: inspect.file })
      if (!inspect.picked?.hall) failures.push({ width, theme, points, error: 'the picked hall did not read as the hall', inspect })
      if (inspect.homes !== inspect.censusHomes || inspect.people !== inspect.censusPeople) failures.push({ width, theme, points, error: 'the ledger does not count as the census does', inspect })
      await page.evaluate(() => { window.viewer.select(null) })
      await page.waitForTimeout(100)
      const before = await page.evaluate(() => window.inspections || 0)
      await page.mouse.click(Math.round(width / 2), Math.round(height / 2))
      await page.waitForTimeout(250)
      inspect.tap = await page.evaluate((n) => ({ calls: (window.inspections || 0) - n, picked: window.inspected ? window.inspected.type : null }), before)
      await page.evaluate(() => { window.viewer.select(null) })
      // Animation is local presentation. Neither the ledger nor a picked building may read its
      // speculative inventories; a newly received server save must replace their facts together.
      inspect.settlement = await page.evaluate(async () => {
        const save = await (await fetch('/save/' + new URLSearchParams(location.search).get('points'))).json()
        window.viewer.setSave(JSON.stringify(save))
        const hall = save.world.entities.find(e => e.components['Town/TownHall'])
        window.viewer.select(hall.id)
        const before = JSON.stringify(window.viewer.ledger())
        const picked = JSON.stringify(window.viewer.inspection())
        window.viewer.setSpeed(4)
        await new Promise(resolve => setTimeout(resolve, 1200))
        window.viewer.setSpeed(0)
        const stable = JSON.stringify(window.viewer.ledger()) === before && JSON.stringify(window.viewer.inspection()) === picked
        const inventory = hall.components['Town/Inventory']
        const original = window.viewer.ledger().stores.find(x => x.good === 'wool')?.amount ?? 0
        inventory.stock.wool += 17
        window.viewer.setSave(JSON.stringify(save))
        const replaced = (window.viewer.ledger().stores.find(x => x.good === 'wool')?.amount ?? 0) === original + 17
        return { stable, replaced }
      })
      if (!inspect.settlement.stable || !inspect.settlement.replaced) failures.push({ width,theme,points,error:'server settlement was replaced by local animation or failed to refresh',settlement:inspect.settlement })
      await page.evaluate(async () => { window.viewer.setSave(await (await fetch('/save/' + new URLSearchParams(location.search).get('points'))).text()); window.viewer.select(null) })
    }
    let commitment = null
    if (points === 26000 && process.env.TOWN_COMMITMENT_REVIEW) {
      await page.evaluate(async () => {
        const save = await (await fetch('/save/26000')).json()
        const previous = save.agDevelopment.commitment || 0
        save.agDevelopment = { ...save.agDevelopment, commitment: 0,
          waterworks: save.agDevelopment.waterworks - previous,
          power: save.agDevelopment.power - previous, industry: save.agDevelopment.industry - previous }
        window.commitmentBaseline = save
        window.viewer.setSave(JSON.stringify(save))
        window.viewer.overview()
      })
      await page.waitForTimeout(250)
      const before = await page.screenshot({ path: resolve(directory, `commitment-0-${theme}-${width}.png`) })
      const commitmentInputs = await page.evaluate(() => {
        const save = structuredClone(window.commitmentBaseline)
        for (const key of ['waterworks', 'power', 'industry']) save.agDevelopment[key] += 4
        save.agDevelopment.commitment = 4
        window.viewer.setSave(JSON.stringify(save))
        window.viewer.overview()
        return { pointsUnchanged: save.agDevelopment.points === window.commitmentBaseline.agDevelopment.points,
          savedWorldUnchanged: JSON.stringify(save.world) === JSON.stringify(window.commitmentBaseline.world) }
      })
      await page.waitForTimeout(250)
      const after = await page.screenshot({ path: resolve(directory, `commitment-4-${theme}-${width}.png`) })
      commitment = await page.evaluate(async ([a, b]) => {
        const read = async raw => { const image = new Image(); image.src = 'data:image/png;base64,' + raw; await image.decode(); const c = document.createElement('canvas'); c.width = image.width; c.height = image.height; const ctx = c.getContext('2d'); ctx.drawImage(image, 0, 0); return ctx.getImageData(0, 0, c.width, c.height).data }
        const x = await read(a), y = await read(b)
        let changedPixels = 0
        for (let i = 0; i < x.length; i += 4) if (x[i] !== y[i] || x[i + 1] !== y[i + 1] || x[i + 2] !== y[i + 2]) changedPixels++
        return { changedPixels }
      }, [before.toString('base64'), after.toString('base64')])
      Object.assign(commitment, commitmentInputs)
      if (commitment.changedPixels < 20 || !commitment.pointsUnchanged || !commitment.savedWorldUnchanged) failures.push({width,theme,points,error:'saved commitment facilities are not visible',commitment})
      await page.evaluate(() => window.viewer.setSave(JSON.stringify(window.commitmentBaseline)))
    }
    if (!paused) failures.push({width,theme,points,error:'paused viewer changed pixels'})
    const diagnostics = await page.evaluate(() => {
      const stats=window.viewer?.stats?.(),canvas=document.querySelector('canvas')
      const gl=/webgl/i.test(stats?.backend || '') ? canvas?.getContext('webgl2') || canvas?.getContext('webgl') : null
      const ext=gl?.getExtension('WEBGL_debug_renderer_info')
      return { stats, gpu:ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unavailable' }
    })
    if(errors.length && !failure) failures.push({width,theme,points,error:'viewer lifecycle emitted browser errors',errors})
    results.push({ width,height,theme,points,file,errors,failure,paused,pixelGrid,exported,frameMs,diagnostics,lifecycle,sites,inspect,commitment })
    await page.close()
    console.log(JSON.stringify(results.at(-1)))
  }
} finally { await browser.close(); await new Promise(r => server.close(r)) }
await writeFile(resolve(directory,'render-report.json'),JSON.stringify({results,failures},null,2))
if (failures.length) process.exitCode = 1
