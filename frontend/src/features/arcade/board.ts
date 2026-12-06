import { course, width, type Game } from './game'

const cell = 24
const pad = 7
export const boardWidth = width * cell + pad * 2
export const boardHeight = course.maze.length * cell + pad * 2
const ink = '#000'
// The maze is black in both themes; its light colour is white, like the paper.
const paper = '#ffffff'
const center = (index: number) => (index + .5) * cell + pad

// Draw the connected wall skeleton twice to form the rounded, hollow maze rails.
function drawWalls(ctx: CanvasRenderingContext2D) {
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const [thickness, color] of [[12, paper], [9, ink]] as const) {
    ctx.strokeStyle = color
    ctx.fillStyle = color
    ctx.lineWidth = thickness
    ctx.beginPath()
    course.maze.forEach((row, y) => {
      for (let x = 0; x < width; x++) {
        if (row[x] !== '#') continue
        const cx = center(x), cy = center(y)
        if (row[x + 1] === '#') { ctx.moveTo(cx, cy); ctx.lineTo(cx + cell, cy) }
        if (course.maze[y + 1]?.[x] === '#') { ctx.moveTo(cx, cy); ctx.lineTo(cx, cy + cell) }
        // A wall can be a single post.
        ctx.moveTo(cx, cy); ctx.lineTo(cx + .01, cy)
      }
    })
    ctx.stroke()
  }
  const x = center(12), y = center(8)
  ctx.fillStyle = ink
  ctx.fillRect(x - 27, y - 9, 54, 18)
  ctx.fillStyle = paper
  ctx.font = 'bold 16px Jost, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('AG_>', x, y + 1)
}

const ghostPixels = [
  '   #####   ', '  #######  ', ' ######### ', '###########',
  '###########', '###########', '###########', '###########',
  '###########', '### ### ###', '##   #   ##',
]
function drawGhost(ctx: CanvasRenderingContext2D, pos: number, dir: number, powered: boolean) {
  const x = center(pos % width) - 11, y = center(Math.floor(pos / width)) - 11
  ctx.fillStyle = paper
  ghostPixels.forEach((row, dy) => {
    for (let dx = 0; dx < row.length; dx++) if (row[dx] === '#') ctx.fillRect(x + dx*2, y + dy*2, 2, 2)
  })
  ctx.fillStyle = ink
  const look = dir === 1 ? 1 : dir === -1 ? -1 : 0
  for (const dx of [5, 13]) ctx.fillRect(x + dx + look, y + 7, powered ? 2 : 4, 4)
  if (powered) for (let i = 0; i < 5; i++) ctx.fillRect(x + 5 + 2*i, y + 14 + (i%2)*2, 2, 2)
}

export function drawBoard(canvas: HTMLCanvasElement, game: Game, reducedMotion: boolean) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const ratio = Math.min(window.devicePixelRatio || 1, 3)
  const actualWidth = Math.max(1, Math.round(canvas.clientWidth * ratio))
  const actualHeight = Math.round(actualWidth * boardHeight / boardWidth)
  if (canvas.width !== actualWidth || canvas.height !== actualHeight) {
    canvas.width = actualWidth
    canvas.height = actualHeight
  }
  ctx.setTransform(actualWidth / boardWidth, 0, 0, actualHeight / boardHeight, 0, 0)
  ctx.fillStyle = ink
  ctx.fillRect(0, 0, boardWidth, boardHeight)
  drawWalls(ctx)
  ctx.fillStyle = paper
  game.board.forEach((tile, i) => {
    if (tile !== '.' && tile !== 'o') return
    const x = center(i % width), y = center(Math.floor(i / width))
    ctx.beginPath(); ctx.arc(x, y, tile === 'o' ? 6 : 1.9, 0, Math.PI * 2); ctx.fill()
  })
  for (const ghost of game.ghosts) {
    if (ghost.rest === 0) drawGhost(ctx, ghost.pos, ghost.dir, game.power > 0)
  }
  const { pos, dir } = game.player
  const x = center(pos % width), y = center(Math.floor(pos / width))
  const angle = dir === -1 ? Math.PI : dir === width ? Math.PI/2 : dir === -width ? -Math.PI/2 : 0
  const bite = !reducedMotion && game.tick % 2 ? .13 : .68
  ctx.fillStyle = paper
  ctx.beginPath(); ctx.moveTo(x,y); ctx.arc(x,y,11,angle+bite,angle+2*Math.PI-bite); ctx.closePath(); ctx.fill()
}
