import { emptyEndlessRecord, mergeEndlessRecord } from '../src/game/endlessRecord.ts'

const endlessResult = { won: false, reason: 'test', levelId: 6, wave: 7, destroyed: 23, elapsed: 145, playerHp: 0, playerMaxHp: 3 }
const updated = mergeEndlessRecord(emptyEndlessRecord, endlessResult)
if (updated.wave !== 7 || updated.destroyed !== 23 || updated.elapsed !== 145) throw new Error('无尽记录首次合并失败')
const preserved = mergeEndlessRecord(updated, { ...endlessResult, wave: 5, destroyed: 9, elapsed: 88 })
if (preserved.wave !== 7 || preserved.destroyed !== 23 || preserved.elapsed !== 145) throw new Error('无尽记录不应被较低成绩覆盖')
if (mergeEndlessRecord(updated, { ...endlessResult, levelId: 1 }) !== updated) throw new Error('主线结果不应更新无尽记录')
console.log('无尽模式纪录验证通过：最高波次、击毁数和坚持时间均正确保留。')
