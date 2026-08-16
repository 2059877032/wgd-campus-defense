import type { BattleResult } from './types'

export type EndlessRecord = { wave: number; destroyed: number; elapsed: number }

export const emptyEndlessRecord: EndlessRecord = { wave: 0, destroyed: 0, elapsed: 0 }

export function mergeEndlessRecord(previous: EndlessRecord, result: BattleResult): EndlessRecord {
  if (result.levelId !== 6) return previous
  return {
    wave: Math.max(previous.wave, result.wave),
    destroyed: Math.max(previous.destroyed, result.destroyed),
    elapsed: Math.max(previous.elapsed, result.elapsed),
  }
}
