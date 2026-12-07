/** Real viewer/CSP review with synthetic saves, separate from the page tests' stub viewer. */
import { chromium } from '@playwright/test'
import { createServer } from 'node:http'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { resolve, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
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
      response.end(`import{mountTown}from'/town-viewer/viewer.js';const p=new URLSearchParams(location.search);const theme=p.get('theme')||'light';document.body.style.background=theme==='dark'?'#000':'#f5f5f2';const save=await(await fetch('/save/'+p.get('points'))).text();try{window.viewer=await mountTown(document.querySelector('#town'),{save,theme,locale:'zh',speed:0,weather:{day:20794,month:12,sky:p.get('sky')||'clear',spell:null,typhoon:false},onReady(){window.ready=true},onError(e){window.failure=String(e.stack||e)}})}catch(e){window.failure=String(e.stack||e)}`)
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
  for (const [width,height] of (process.env.TOWN_QUICK ? [[1440,900]] : [[1440,900],[390,700]])) for (const theme of ['light','dark']) for (const points of (process.env.TOWN_QUICK ? [26] : [26,260,2600,26000])) {
    const page = await browser.newPage({ viewport: { width,height }, deviceScaleFactor: 1, bypassCSP: false, reducedMotion: 'reduce' })
    const errors = []; page.on('pageerror',e => errors.push(String(e)))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());else if(/shader|program|ERROR:/.test(m.text()))console.log(m.type(),m.text())})
    await page.goto(`http://127.0.0.1:${port}/?points=${points}&theme=${theme}&sky=rain`)
    await page.waitForFunction(() => window.ready || window.failure, null, { timeout: 60000 })
    const failure = await page.evaluate(() => window.failure || null)
    if (failure || errors.length) failures.push({ width,theme,points,failure,errors })
    await page.waitForTimeout(700)
    const file = resolve(directory, `town-${points}-${theme}-${width}.png`)
    const first = await page.screenshot({ path: file })
    await page.waitForTimeout(150)
    const paused = first.equals(await page.screenshot())
    let exported = null, frameMs = null
    if (points === 26) {
      const bytes = await page.evaluate(async () => Array.from(new Uint8Array(await (await window.viewer.picture(1200,630,'image/png',1,'overview')).arrayBuffer())))
      exported = resolve(directory,`export-${theme}-${width}.png`)
      await writeFile(exported,Buffer.from(bytes))
    }
    if (points === 26000) frameMs = await page.evaluate(async () => {
      window.viewer.setSpeed(1)
      const frames=[];let previous=performance.now()
      for(let i=0;i<30;i++){await new Promise(requestAnimationFrame);const now=performance.now();frames.push(now-previous);previous=now}
      window.viewer.setSpeed(0)
      return { mean:frames.reduce((a,b)=>a+b,0)/frames.length,p95:[...frames].sort((a,b)=>a-b)[28] }
    })
    if (!paused) failures.push({width,theme,points,error:'paused viewer changed pixels'})
    results.push({ width,height,theme,points,file,errors,failure,paused,exported,frameMs })
    await page.close()
    console.log(JSON.stringify(results.at(-1)))
  }
} finally { await browser.close(); await new Promise(r => server.close(r)) }
await writeFile(resolve(directory,'render-report.json'),JSON.stringify({results,failures},null,2))
if (failures.length) process.exitCode = 1
