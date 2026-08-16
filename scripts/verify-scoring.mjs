import { scoreMission } from '../src/game/scoring.ts'
import { getLevel } from '../src/game/levels.ts'

const completedLevelOne = getLevel(1).enemyPlan.length
const makeResult = (overrides = {}) => ({
  won: true,
  reason: '区域权限恢复',
  levelId: 1,
  wave: 3,
  destroyed: completedLevelOne,
  elapsed: 60,
  playerHp: 3,
  playerMaxHp: 3,
  ...overrides,
})

const cases = [
  ['S', makeResult()],
  ['A', makeResult({ playerHp: 2, elapsed: 80 })],
  ['B', makeResult({ playerHp: 1, elapsed: 280 })],
]

for (const [expected, result] of cases) {
  const grade = scoreMission(result, completedLevelOne)
  if (!grade || grade.letter !== expected) throw new Error(`评分校验失败：期望 ${expected}，实际 ${grade?.letter ?? 'null'}`)
}

if (scoreMission(makeResult({ levelId: 6 }), completedLevelOne) !== null) throw new Error('无尽模式不应返回主线评分')
if (scoreMission(makeResult({ won: false }), completedLevelOne) !== null) throw new Error('失败结算不应返回主线评分')

console.log('关卡评分验证通过：S/A/B 分段、无尽模式与失败结算均符合预期。')
