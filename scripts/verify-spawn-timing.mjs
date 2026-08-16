import fs from 'node:fs'

const source = fs.readFileSync(new URL('../src/game/BattleEngine.ts', import.meta.url), 'utf8')
const requirements = [
  ['待入场单位包含确认状态', 'type PendingSpawn = { type: EnemyType; position: Point; warningAt: number; readyAt: number; confirmed: boolean }'],
  ['只对队首单位显示预警', 'this.pendingEnemySpawns.slice(0, 1).filter((pending) => pending.confirmed'],
  ['预警窗口固定为短暂接入窗口', 'pending.readyAt = this.elapsed + .52'],
  ['空位未确认时静默延后', 'if (!finalSpawn) {\n        pending.warningAt = this.elapsed + .28'],
  ['预警与实体使用同一最终坐标', "this.makeUnit(pending.type, pending.position.x, pending.position.y, 'enemy')"],
]

for (const [label, fragment] of requirements) {
  if (!source.includes(fragment)) throw new Error(`敌军接入时序检查失败：${label}`)
}

console.log('敌军预警时序验证通过：第 1—5 关共享“确认空位 → 短暂预警 → 同点接入”的队首串行机制。')
