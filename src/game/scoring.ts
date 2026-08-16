import type { BattleResult } from './types'

export type MissionGrade = { letter: 'S' | 'A' | 'B'; score: number; note: string }

export function scoreMission(result: BattleResult, enemyCount: number): MissionGrade | null {
  if (!result.won || result.levelId === 6) return null
  const healthScore = (result.playerHp / Math.max(1, result.playerMaxHp)) * 45
  const targetSeconds = 74 + enemyCount * 16 + result.levelId * 16
  const timeScore = Math.max(0, Math.min(30, 30 * (1 - result.elapsed / targetSeconds)))
  const clearScore = Math.min(25, (result.destroyed / Math.max(1, enemyCount)) * 25)
  const score = Math.round(healthScore + timeScore + clearScore)
  if (score >= 88) return { letter: 'S', score, note: '战术执行精准，防线恢复效率出色。' }
  if (score >= 72) return { letter: 'A', score, note: '任务完成稳定，仍可尝试缩短作战时间。' }
  return { letter: 'B', score, note: '任务已完成，建议优化受击控制与推进节奏。' }
}
