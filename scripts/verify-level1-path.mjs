import { enemySpawnAnchors, getWallLayout } from '../src/game/mapLayouts.ts'

const WORLD_W = 1280
const WORLD_H = 720
const CELL = 44
const RADIUS = 30
const cols = Math.floor(WORLD_W / CELL)
const rows = Math.floor(WORLD_H / CELL)
const toPoint = (col, row) => ({ x: col * CELL + CELL / 2, y: row * CELL + CELL / 2 })

const pathExists = (levelId, start, end) => {
  const walls = getWallLayout(levelId)
  const isOpen = ({ x, y }) => x >= RADIUS && x <= WORLD_W - RADIUS && y >= RADIUS && y <= WORLD_H - RADIUS && !walls.some(({ x: wx, y: wy, w, h }) => x + RADIUS > wx && x - RADIUS < wx + w && y + RADIUS > wy && y - RADIUS < wy + h)
  const nearestOpen = (point) => {
    const origin = { col: Math.floor(point.x / CELL), row: Math.floor(point.y / CELL) }
    for (let radius = 0; radius < 5; radius += 1) {
      for (let row = origin.row - radius; row <= origin.row + radius; row += 1) {
        for (let col = origin.col - radius; col <= origin.col + radius; col += 1) {
          if (col < 0 || row < 0 || col >= cols || row >= rows || (radius > 0 && Math.abs(col - origin.col) !== radius && Math.abs(row - origin.row) !== radius)) continue
          if (isOpen(toPoint(col, row))) return { col, row }
        }
      }
    }
    return null
  }
  const source = nearestOpen(start)
  const destination = nearestOpen(end)
  if (!source || !destination) return false
  const index = (col, row) => row * cols + col
  const queue = [source]
  const visited = new Set([index(source.col, source.row)])
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const current = queue[cursor]
    if (current.col === destination.col && current.row === destination.row) return true
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const col = current.col + dx
      const row = current.row + dy
      const key = index(col, row)
      if (col < 0 || row < 0 || col >= cols || row >= rows || visited.has(key) || !isOpen(toPoint(col, row))) continue
      visited.add(key)
      queue.push({ col, row })
    }
  }
  return false
}

const playerSpawn = { x: 258, y: 550 }
const unreachable = []

for (const levelId of [1, 2, 3, 4, 5, 6]) {
  const reachableAnchors = enemySpawnAnchors.filter((spawn) => pathExists(levelId, playerSpawn, spawn) && pathExists(levelId, spawn, playerSpawn))
  if (reachableAnchors.length < 8) {
    unreachable.push({ levelId, reachableAnchors: reachableAnchors.length })
  }
}

if (unreachable.length) {
  console.error('存在可双向抵达的敌军出生锚点不足 8 个的关卡：', unreachable)
  process.exit(1)
}

console.log('全关卡连通性验证通过：第 1—5 关及无尽模式均保留至少 8 个可双向抵达的敌军出生锚点；运行时会补充可达网格点以完成分散出生。')
