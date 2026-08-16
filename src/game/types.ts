import type { EnemyType } from './levels'

export type Weapon = 'cannon' | 'grenade' | 'pulse'

export type BattleSnapshot = {
  playerHp: number
  playerMaxHp: number
  enemies: number
  wave: number
  weapon: Weapon
  unlockedWeapons: number
  message: string
  elapsed: number
}

export type BattleResult = {
  won: boolean
  reason: string
  levelId: number
  wave: number
  destroyed: number
  elapsed: number
}

export type Unit = {
  id: string
  team: 'player' | 'enemy'
  type: 'player' | EnemyType
  x: number
  y: number
  angle: number
  hp: number
  maxHp: number
  speed: number
  cooldown: number
  disabled: number
  flash: number
}
