import type { Painter } from './painter'
import type { Setting } from './index'
import { BELT, LEAN, type Print, type WordKey } from './belt'
import { card } from './cards'
import { RAD, type View } from './view'

/**
 * The slogans on the ground. Each dot of the screen is asked which place of the earth it shows, by the same projection as in
 * networkGlobe.ts, and that place is looked up in one picture with all slogans. So the letters run along the parallels, stand on
 * the meridians and grow narrow towards the edge exactly as the land under them does.
 */
const FLAT = `
attribute vec2 corner; void main() { gl_Position = vec4(corner, 0.0, 1.0); }`
const GROUND = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D page; uniform vec2 paper; uniform vec2 tile; uniform vec2 strip; uniform vec2 cell; uniform float grain; uniform vec2 reach; uniform float halo;
uniform float tall; uniform vec2 middle; uniform float radius; uniform vec2 lean; uniform vec2 belt; uniform float away; uniform float unit;
uniform float storm; uniform float shown; uniform float told; uniform float tear; uniform float beat;
uniform vec3 inks[4]; uniform vec3 ground;
float any(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float word(vec2 b) {
  if (abs(b.x) > reach.x || abs(b.y) > reach.y) return 0.0;
  // Written twice as fine as the screen, and its edge drawn tight: a letter that turns stays as sharp as one that stands. The small
  // words are written in another colour, because they come a moment later.
  vec4 ink = texture2D(page, (tile + (b + reach) * grain) / paper);
  return smoothstep(0.18, 0.82, ink.a) * (ink.g > ink.r ? smoothstep(0.55, 0.95, told) : 1.0);
}
void main() {
  vec2 p = (vec2(gl_FragCoord.x, tall - gl_FragCoord.y) - middle) / radius;
  p.y = -p.y;
  float square = dot(p, p);
  if (square > 0.99) discard;
  float z = sqrt(1.0 - square);
  float height = p.y * lean.y + z * lean.x;
  float depth = z * lean.y - p.y * lean.x;
  vec2 b = vec2((atan(p.x, depth) - away) * belt.y, belt.x - asin(height)) * unit;
  if (abs(b.x) > reach.x || abs(b.y) > reach.y) discard;
  float light = smoothstep(0.2, 0.8, z);
  vec2 at = floor(b / cell);
  vec2 heart = (at + 0.5) * cell;
  float mine = any(at);
  float far = length(heart / reach);
  float own = (shown * 1.5 - 0.5 * abs(heart.x) / reach.x - mine * 0.4) / 0.35;
  bool stormy = any(at + beat) + smoothstep(0.35, 1.05, far) * 0.9 < storm;
  bool built = own > 0.0 && own < 1.0 && word(heart) > 0.2;
  vec4 colour = vec4(0.0);
  if (stormy || built) {
    float kind = any(at * 1.7 + beat);
    vec3 ink = kind > 0.9 ? inks[2] : kind > 0.66 ? inks[1] : inks[0];
    vec2 place = strip + vec2(floor(any(at + beat * 3.1 + 5.0) * 93.0) * cell.x + clamp(b.x - at.x * cell.x, 0.5, cell.x - 0.5), b.y - at.y * cell.y) * grain;
    colour = mix(vec4(ground, 1.0), vec4(ink, 1.0), texture2D(page, place / paper).a * light);
  } else if (own >= 1.0) {
    vec2 q = b;
    if (tear > 0.0) q.x += (any(vec2(floor(b.y / cell.y * 0.8), beat)) - 0.5) * tear * cell.x * 5.0;
    // The land steps back from the letters, by their own shape.
    float near = 0.0;
    for (int i = 0; i < 8; i++) {
      float turn = float(i) * 0.7854;
      vec2 way = vec2(cos(turn), sin(turn)) * halo;
      near = max(near, max(word(q + way), word(q + way * 1.9)));
    }
    float body = word(q);
    // The ground of a title card is dark: the land steps back from the whole of it, and comes back at its edge sign by sign.
    vec2 rim = abs(heart) / reach;
    float veil = step(mine * 0.9, smoothstep(1.0, 0.62, rim.x) * smoothstep(1.0, 0.62, rim.y)) * 0.80 * clamp(own - 1.0, 0.0, 1.0);
    colour = vec4(ground, 1.0) * max(max(near, body), veil);
    if (tear > 0.0) {
      colour = mix(colour, vec4(inks[2], 1.0), word(q + vec2(tear * cell.x * 0.7, 0.0)) * light);
      colour = mix(colour, vec4(inks[1], 1.0), word(q - vec2(tear * cell.x * 0.7, 0.0)) * light);
    }
    colour = mix(colour, vec4(inks[0], 1.0), body * light);
  }
  gl_FragColor = colour;
}`

/** Where one slogan stands in the picture, and half its width and height, in CSS pixels. */
interface Place { x: number; y: number; wide: number; high: number }
/** The two cuts of the slogans (title.woff2 and title-small.woff2), and what stands in for them where they do not come. */
const cut = (small?: boolean) => `${small ? 600 : 900} 100px '${small ? 'AG Title Small' : 'AG Title'}', 'Noto Serif SC', 'Songti SC', 'SimSun', serif`
/** The air between two signs of a line, in parts of their height: more between small ones. */
const air = (small?: boolean, cjk = true) => (small ? (cjk ? 0.08 : 0.09) : cjk ? 0.06 : 0.03)

export function createPrint(painter: Painter) {
  const { gl } = painter
  const made = painter.build(FLAT, GROUND)
  if (!made) return undefined
  const corners = gl.createBuffer()
  gl.activeTexture(gl.TEXTURE3)
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, name, value)
  let places = new Map<WordKey, Place>()
  let sheet = { width: 1, height: 1, grain: 1, strip: 0, halo: 3, cell: [6, 10] as [number, number] }
  let ground = new Float32Array(3)

  return {
    /** All slogans in one picture, written once for a size of the earth. */
    write({ view, slogans, cjk, paint }: Setting) {
      const canvas = document.createElement('canvas')
      const draw = canvas.getContext('2d')!
      const { radius } = view
      const measure = (text: string, small?: boolean) => { draw.font = cut(small); return Math.max(0.01, [...text].reduce((sum, sign) => sum + draw.measureText(sign).width / 100, 0) + ([...text].length - 1) * air(small, cjk)) }
      const all = (Object.entries(slogans) as Array<[WordKey, Setting['slogans'][WordKey]]>).map(([key, slogan]) => ({ key, card: card(key, slogan, cjk, measure) }))
      // One large sign has the same size on every card.
      const size = Math.min(...all.map(({ card: { wide, high } }) => Math.min((radius * 1.08) / wide, (radius * 0.86) / high)))
      const cell: [number, number] = [Math.max(5, size * 0.15), Math.max(5, size * 0.15) * 1.65]
      const written = all.map(({ key, card: one }) => ({ key, card: one, wide: Math.ceil((one.wide * size) / 2 + cell[0] * 4), high: Math.ceil((one.high * size) / 2 + cell[1] * 2) }))
      const grain = Math.min(3, painter.sharpness() * 2)
      const half = Math.max(...written.map(({ wide }) => wide)) * 2 + 4
      const row = Math.max(...written.map(({ high }) => high)) * 2 + 4
      const strip = row * Math.ceil(written.length / 2)
      canvas.width = Math.min(painter.widest, Math.ceil(Math.max(cell[0] * 94, half * 2) * grain))
      canvas.height = Math.ceil((strip + cell[1] + 2) * grain)
      draw.scale(grain, grain)
      draw.textAlign = 'center'
      draw.textBaseline = 'middle'
      places = new Map(written.map(({ key, card: one, wide, high }, i) => {
        const [x, y] = [2 + (i % 2) * half, 2 + Math.floor(i / 2) * row]
        const [left, top] = [x + wide - (one.wide * size) / 2, y + high - (one.high * size) / 2]
        for (const piece of one.pieces) {
          draw.fillStyle = piece.small ? '#0f0' : '#f00'
          const signs = [...piece.text]
          // Each sign is set by itself, so the air between them is ours. Capitals have no tail: they fill the height of their line.
          const tall = piece.upright ? (piece.high / signs.length) * 0.9 : piece.high
          const across = piece.upright ? piece.wide : piece.wide / measure(piece.text, piece.small)
          draw.font = cut(piece.small)
          draw.textBaseline = 'alphabetic'
          let at = piece.left
          signs.forEach((text, n) => {
            const wide = piece.upright ? 1 : draw.measureText(text).width / 100
            draw.save()
            draw.translate(left + (at + (across * wide) / 2) * size, top + (piece.upright ? (n + 0.5) * (piece.high / signs.length) + piece.top : piece.top + tall / 2) * size)
            draw.scale((across * size) / 100, (tall * size * (cjk ? 1 : 1.34)) / 100)
            draw.fillText(text, 0, cjk ? 38 : 35.5)
            draw.restore()
            if (!piece.upright) at += across * (wide + air(piece.small, cjk))
          })
        }
        return [key, { x, y, wide, high }]
      }))
      draw.fillStyle = '#f00'
      draw.font = `600 ${cell[0] / 0.6}px ${paint.font}`
      for (let i = 0; i < 93; i++) draw.fillText(String.fromCharCode(33 + i), (i + 0.5) * cell[0], strip + cell[1] * 0.54, cell[0])
      sheet = { width: canvas.width, height: canvas.height, grain, strip, halo: Math.max(2.6, size * 0.085), cell }
      gl.activeTexture(gl.TEXTURE3)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas)
      ground = painter.rgb(paint.paper)
    },
    draw(view: View, now: Print, time: number) {
      const place = places.get(now.key)
      if (!place) return
      const ratio = painter.sharpness()
      const { width, height } = gl.canvas
      const [cx, cy, radius] = [view.cx * ratio, view.cy * ratio, view.radius * ratio]
      const cos = Math.cos(BELT * RAD)
      // Only the part of the screen it can reach is asked.
      const span = place.wide / view.radius / cos
      const [a, b] = [Math.max(-1.5, now.away * RAD - span), Math.min(1.5, now.away * RAD + span)]
      const [left, right] = [cx + Math.sin(a) * radius - 2, cx + Math.sin(b) * radius + 2]
      const deep = place.high * ratio + radius * 0.3
      const [x0, x1, y0, y1] = [(left / width) * 2 - 1, (right / width) * 2 - 1, 1 - ((cy - deep) / height) * 2, 1 - ((cy + deep) / height) * 2]
      const at = made.at
      gl.useProgram(made.program)
      gl.bindBuffer(gl.ARRAY_BUFFER, corners)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([x0, y0, x1, y0, x0, y1, x1, y1]), gl.DYNAMIC_DRAW)
      const corner = gl.getAttribLocation(made.program, 'corner')
      gl.enableVertexAttribArray(corner)
      gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0)
      gl.uniform1i(at('page'), 3)
      gl.uniform2f(at('paper'), sheet.width, sheet.height)
      gl.uniform2f(at('tile'), place.x * sheet.grain, place.y * sheet.grain)
      gl.uniform2f(at('strip'), 0, sheet.strip * sheet.grain)
      gl.uniform2f(at('cell'), ...sheet.cell)
      gl.uniform2f(at('reach'), place.wide, place.high)
      gl.uniform2f(at('middle'), cx, cy)
      gl.uniform2f(at('lean'), Math.sin(LEAN * RAD), Math.cos(LEAN * RAD))
      gl.uniform2f(at('belt'), BELT * RAD, cos)
      gl.uniform1f(at('grain'), sheet.grain)
      gl.uniform1f(at('halo'), sheet.halo)
      gl.uniform1f(at('tall'), height)
      gl.uniform1f(at('radius'), radius)
      gl.uniform1f(at('unit'), view.radius)
      gl.uniform1f(at('away'), now.away * RAD)
      gl.uniform1f(at('beat'), Math.floor(time * 16) % 97)
      for (const name of ['storm', 'shown', 'told', 'tear'] as const) gl.uniform1f(at(name), now[name])
      gl.uniform3fv(at('inks[0]'), painter.inks())
      gl.uniform3fv(at('ground'), ground)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    },
  }
}
