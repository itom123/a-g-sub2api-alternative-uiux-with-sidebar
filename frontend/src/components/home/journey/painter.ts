import type { Grid } from './grid'

/**
 * The graphics card's part: it draws the sheet of letters from one small picture of all signs. One triangle a frame, so an old
 * phone keeps up as well.
 */
const SHEET = `
attribute vec2 corner; void main() { gl_Position = vec4(corner, 0.0, 1.0); }`
const LETTERS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D cells; uniform sampler2D signs;
uniform float tall; uniform vec2 cell; uniform vec2 grid; uniform float start;
uniform vec3 inks[4];
void main() {
  vec2 p = vec2(gl_FragCoord.x - start, tall - gl_FragCoord.y);
  vec2 at = floor(p / cell);
  vec4 one = texture2D(cells, (at + 0.5) / grid);
  float sign = floor(one.r * 255.0 + 0.5);
  float line = floor(sign / 16.0);
  vec2 place = (vec2(sign - line * 16.0, line) * cell + p - at * cell) / (vec2(16.0, 6.0) * cell);
  float cover = texture2D(signs, place).a * one.g;
  float kind = floor(one.b * 255.0 + 0.5);
  vec3 ink = kind < 0.5 ? inks[0] : kind < 1.5 ? inks[1] : kind < 2.5 ? inks[2] : inks[3];
  gl_FragColor = vec4(ink * cover, cover);
}`

export interface Paint { inks: [string, string, string, string]; paper: string; font: string }

function rgb(value: string): [number, number, number] {
  const context = document.createElement('canvas').getContext('2d')!
  context.fillStyle = value
  context.fillRect(0, 0, 1, 1)
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data
  return [r! / 255, g! / 255, b! / 255]
}

export function createPainter(canvas: HTMLCanvasElement) {
  const wish: WebGLContextAttributes = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' }
  // Refused where no graphics card helps and the processor has to draw every dot: there it is asked again, and `weak` says so.
  const strong = canvas.getContext('webgl', { ...wish, failIfMajorPerformanceCaveat: true })
  const gl = strong ?? canvas.getContext('webgl', wish)
  if (!gl) return undefined
  const build = (vertex: string, fragment: string) => {
    const program = gl.createProgram()!
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(program, shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return undefined
    const places = new Map<string, WebGLUniformLocation | null>()
    return { program, at: (name: string) => { if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name)); return places.get(name)! } }
  }
  const letters = build(SHEET, LETTERS)
  if (!letters) return undefined

  const sheet = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, sheet)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)

  const texture = (unit: number, filter: number) => {
    const made = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, made)
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, name, value)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
  }
  texture(0, gl.NEAREST)
  texture(1, gl.NEAREST)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)

  let ratio = 1
  let size: [number, number] = [0, 0]
  let sheetSize = ''
  let inks = new Float32Array(12)

  return {
    /** For what else is drawn on the same canvas (print.ts). */
    gl, build,
    rgb: (value: string) => Float32Array.from(rgb(value)),
    inks: () => inks,
    /** The widest picture the card takes. */
    widest: gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
    setup(grid: Grid, width: number, height: number, sharpness: number, paint: Paint) {
      // A cell is a whole number of dots of the screen: every sign is as sharp as the text of the page.
      const cell = Math.max(3, Math.round(grid.cw * sharpness))
      ratio = cell / grid.cw
      const tall = Math.max(5, Math.round(grid.ch * ratio))
      size = [cell, tall]
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      const atlas = document.createElement('canvas')
      atlas.width = cell * 16
      atlas.height = tall * 6
      const context = atlas.getContext('2d')!
      context.font = `600 ${(cell / 0.6).toFixed(2)}px ${paint.font}`
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      for (let i = 1; i < 95; i++) {
        const [x, y] = [(i % 16) * cell, Math.floor(i / 16) * tall]
        context.save()
        context.beginPath()
        context.rect(x, y, cell, tall)
        context.clip()
        context.fillText(String.fromCharCode(i + 32), x + cell / 2, y + tall * 0.54)
        context.restore()
      }
      gl.activeTexture(gl.TEXTURE1)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas)
      inks = Float32Array.from(paint.inks.flatMap(rgb))
      sheetSize = ''
    },
    draw(grid: Grid) {
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.activeTexture(gl.TEXTURE0)
      const now = `${grid.cols}x${grid.rows}`
      if (now === sheetSize) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, grid.cols, grid.rows, gl.RGBA, gl.UNSIGNED_BYTE, grid.data)
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, grid.cols, grid.rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, grid.data)
      sheetSize = now
      gl.useProgram(letters.program)
      gl.bindBuffer(gl.ARRAY_BUFFER, sheet)
      const corner = gl.getAttribLocation(letters.program, 'corner')
      gl.enableVertexAttribArray(corner)
      gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0)
      gl.uniform1i(letters.at('cells'), 0)
      gl.uniform1i(letters.at('signs'), 1)
      gl.uniform1f(letters.at('tall'), canvas.height)
      gl.uniform2f(letters.at('cell'), size[0], size[1])
      gl.uniform2f(letters.at('grid'), grid.cols, grid.rows)
      gl.uniform1f(letters.at('start'), Math.round(grid.ox * ratio))
      gl.uniform3fv(letters.at('inks[0]'), inks)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    weak: !strong,
    /** The dots of the screen for one CSS pixel. */
    sharpness: () => ratio,
    end() { gl.getExtension('WEBGL_lose_context')?.loseContext() },
  }
}
export type Painter = NonNullable<ReturnType<typeof createPainter>>
