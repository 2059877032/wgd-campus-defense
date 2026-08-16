import { getLevel, type EnemyType } from './levels'
import { enemySpawnAnchors, getWallLayout } from './mapLayouts'
import type { BattleResult, BattleSnapshot, Unit, Weapon } from './types'

const WORLD_W = 1280
const WORLD_H = 720
const TAU = Math.PI * 2
const PLAYER_SPAWN = { x: 258, y: 550 }

type Wall = { x: number; y: number; w: number; h: number; hp: number; maxHp: number; steel?: boolean; label?: string }
type ProjectileKind = Weapon | 'laser' | 'scatter' | 'ricochet'
type Shell = { x: number; y: number; vx: number; vy: number; team: 'player' | 'enemy'; weapon: ProjectileKind; ttl: number; damage: number; baseDamage: number; radius: number; bounces: number; maxBounces: number; piercesWalls: boolean }
type Particle = { x: number; y: number; vx: number; vy: number; life: number; maxLife: number; color: string; size: number }
type Explosion = { x: number; y: number; life: number; maxLife: number; maxRadius: number; heavy: boolean }
type SpawnSignal = { x: number; y: number; type: EnemyType; life: number; maxLife: number }
type WeaponSignal = { weapon: Weapon; life: number; maxLife: number }
type Point = { x: number; y: number }
type NavRoute = { key: string; expiresAt: number; points: Point[] }
type TacticalProfile = { preferredRange: number; minRange: number; maxRange: number; flankAngle: number; requiresLine: boolean }
type PatrolRoute = { points: Point[]; index: number; stalledFor: number; lastPosition: Point }
type PendingSpawn = { type: EnemyType; position: Point; warningAt: number; readyAt: number; confirmed: boolean }

export class BattleEngine {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private raf = 0
  private last = 0
  private keys = new Set<string>()
  private pointer = { x: WORLD_W / 2, y: WORLD_H / 2, firing: false }
  private image = new Image()
  private tankImages: Record<string, HTMLImageElement> = {}
  private levelId = 1
  private paused = true
  private ended = false
  private elapsed = 0
  private player!: Unit
  private enemies: Unit[] = []
  private walls: Wall[] = []
  private shells: Shell[] = []
  private particles: Particle[] = []
  private explosions: Explosion[] = []
  private spawnSignals: SpawnSignal[] = []
  private weaponSignal: WeaponSignal | null = null
  private weapon: Weapon = 'cannon'
  private unlockedWeapons = 1
  private wave = 1
  private waveDeployed = 0
  private waveTotal = 0
  private pendingWaveAt: number | null = null
  private playerVelocity = { x: 0, y: 0 }
  private enemyRoutes = new Map<string, NavRoute>()
  private patrolRoutes = new Map<string, PatrolRoute>()
  private pendingEnemySpawns: PendingSpawn[] = []
  private destroyed = 0
  private shake = 0
  private snapshotAt = 0
  private onSnapshot: (snapshot: BattleSnapshot) => void
  private onResult: (result: BattleResult) => void
  private onSound?: (kind: 'fire' | 'hit' | 'break' | 'alarm' | 'select' | 'explosion') => void

  constructor(options: {
    canvas: HTMLCanvasElement
    onSnapshot: (snapshot: BattleSnapshot) => void
    onResult: (result: BattleResult) => void
    onSound?: (kind: 'fire' | 'hit' | 'break' | 'alarm' | 'select' | 'explosion') => void
  }) {
    this.canvas = options.canvas
    const context = this.canvas.getContext('2d')
    if (!context) throw new Error('Canvas 2D context is unavailable')
    this.ctx = context
    this.onSnapshot = options.onSnapshot
    this.onResult = options.onResult
    this.onSound = options.onSound
    this.installInput()
    this.resizeCanvas()
    this.loadImages()
    this.loadLevel(1)
    this.raf = requestAnimationFrame(this.loop)
  }

  private asset(path: string) {
    return `${import.meta.env.BASE_URL}assets/${path}`
  }

  private loadImages() {
    this.image.src = this.asset(getLevel(1).mapImage)
    const assets = {
      player: 'wgd-tank-player-vanguard.png',
      standard: 'wgd-tank-enemy-standard.png',
      scout: 'wgd-tank-enemy-scout.png',
      heavy: 'wgd-tank-enemy-heavy.png',
    }
    Object.entries(assets).forEach(([key, file]) => {
      const image = new Image()
      image.src = this.asset(file)
      this.tankImages[key] = image
    })
  }

  private installInput() {
    window.addEventListener('resize', this.resizeCanvas)
    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('keyup', this.onKeyUp)
    this.canvas.addEventListener('pointermove', this.onPointerMove)
    this.canvas.addEventListener('pointerdown', this.onPointerDown)
    window.addEventListener('pointerup', this.onPointerUp)
  }

  private resizeCanvas = () => {
    const rect = this.canvas.getBoundingClientRect()
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    const width = Math.max(1, Math.round(rect.width * ratio))
    const height = Math.max(1, Math.round(rect.height * ratio))
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width
      this.canvas.height = height
    }
  }

  private onKeyDown = (event: KeyboardEvent) => {
    const key = event.key.toLowerCase()
    this.keys.add(key)
    if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) event.preventDefault()
    if (key === ' ') this.pointer.firing = true
    if (key === '1') this.setWeapon('cannon')
    if (key === '2' && this.unlockedWeapons >= 2) this.setWeapon('grenade')
    if (key === '3' && this.unlockedWeapons >= 3) this.setWeapon('pulse')
    if (key === 'p' || key === 'escape') this.togglePause()
  }

  private onKeyUp = (event: KeyboardEvent) => {
    const key = event.key.toLowerCase()
    this.keys.delete(key)
    if (key === ' ') this.pointer.firing = false
  }

  private onPointerMove = (event: PointerEvent) => {
    const rect = this.canvas.getBoundingClientRect()
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * WORLD_W
    this.pointer.y = ((event.clientY - rect.top) / rect.height) * WORLD_H
  }

  private onPointerDown = () => {
    this.pointer.firing = true
  }

  private onPointerUp = () => {
    this.pointer.firing = false
  }

  loadLevel(levelId: number, unlockedWeapons?: number) {
    this.levelId = levelId
    const level = getLevel(levelId)
    this.image.src = this.asset(level.mapImage)
    this.unlockedWeapons = unlockedWeapons ?? level.unlocks
    this.weapon = this.unlockedWeapons >= 3 ? 'pulse' : this.unlockedWeapons >= 2 ? 'grenade' : 'cannon'
    this.player = this.makeUnit('player', PLAYER_SPAWN.x, PLAYER_SPAWN.y, 'player')
    this.enemies = []
    this.shells = []
    this.particles = []
    this.explosions = []
    this.spawnSignals = []
    this.weaponSignal = null
    this.walls = this.createWalls(levelId)
    this.patrolRoutes.clear()
    this.pendingEnemySpawns = []
    this.elapsed = 0
    this.ended = false
    this.paused = true
    this.destroyed = 0
    this.wave = 1
    this.waveDeployed = 0
    this.waveTotal = 0
    this.pendingWaveAt = null
    this.playerVelocity = { x: 0, y: 0 }
    this.enemyRoutes.clear()
    this.spawnWave()
    this.emitSnapshot(level.battleLine)
  }

  start() {
    if (!this.ended) this.paused = false
  }

  restart() {
    this.loadLevel(this.levelId, this.unlockedWeapons)
    this.start()
  }

  togglePause() {
    if (this.ended) return
    this.paused = !this.paused
    this.emitSnapshot(this.paused ? '战斗已暂停' : '战斗继续')
  }

  setWeapon(weapon: Weapon) {
    const needed = weapon === 'cannon' ? 1 : weapon === 'grenade' ? 2 : 3
    if (needed > this.unlockedWeapons) return
    this.weapon = weapon
    this.weaponSignal = { weapon, life: .7, maxLife: .7 }
    this.onSound?.('select')
    this.emitSnapshot(weapon === 'cannon' ? '训练主炮已就绪' : weapon === 'grenade' ? '爆破榴弹已就绪' : '战术脉冲弹已就绪')
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    window.removeEventListener('resize', this.resizeCanvas)
    window.removeEventListener('keydown', this.onKeyDown)
    window.removeEventListener('keyup', this.onKeyUp)
    this.canvas.removeEventListener('pointermove', this.onPointerMove)
    this.canvas.removeEventListener('pointerdown', this.onPointerDown)
    window.removeEventListener('pointerup', this.onPointerUp)
  }

  private makeUnit(type: 'player' | EnemyType, x: number, y: number, team: 'player' | 'enemy'): Unit {
    const stats = type === 'player'
      ? { hp: 3, speed: 215 }
      : type === 'standard'
        ? { hp: 2, speed: 85 }
      : type === 'scout'
          ? { hp: 1, speed: 142 }
          : type === 'heavy'
            ? { hp: 5, speed: 58 }
            : type === 'laser'
              ? { hp: 3, speed: 82 }
              : type === 'scatter'
                ? { hp: 2, speed: 74 }
                : { hp: 3, speed: 96 }
    return { id: `${type}-${Math.random().toString(36).slice(2)}`, type, team, x, y, angle: -Math.PI / 2, hp: stats.hp, maxHp: stats.hp, speed: stats.speed, cooldown: team === 'enemy' ? 1.2 + Math.random() * 1.1 : 0, disabled: 0, flash: 0 }
  }

  private spawnWave() {
    const level = getLevel(this.levelId)
    const plan = level.id === 6
      ? Array.from({ length: Math.min(3 + this.wave * 2, 14) }, (_, index) => level.enemyPlan[index % level.enemyPlan.length])
      : this.getWaveUnits(level.enemyPlan)
    const spawnPositions = this.getWaveSpawnPositions(plan.length)
    this.waveTotal = plan.length
    this.waveDeployed = 0
    plan.forEach((type, index) => {
      const fallback = enemySpawnAnchors[index % enemySpawnAnchors.length]
      const warningAt = this.elapsed + index * .82
      // 只有前一辆接入结束后才会确认此坐标；预警始终发生在确认后的短暂接入窗口内。
      this.pendingEnemySpawns.push({ type, position: spawnPositions[index] ?? fallback, warningAt, readyAt: warningAt + .52, confirmed: false })
    })
    this.deployPendingEnemies()
  }

  /** 每辆敌军先确认空位，再显示约 0.52 秒预警并接入；预警不会长期停留在被占用的出口。 */
  private deployPendingEnemies() {
    const pending = this.pendingEnemySpawns[0]
    if (!pending || this.elapsed < pending.warningAt) return
    if (!pending.confirmed) {
      const finalSpawn = this.findClearSpawn(pending.position)
      if (!finalSpawn) {
        pending.warningAt = this.elapsed + .28
        pending.readyAt = pending.warningAt + .52
        return
      }
      pending.position = finalSpawn
      pending.confirmed = true
      pending.readyAt = this.elapsed + .52
      return
    }
    if (this.elapsed < pending.readyAt) return
    if (!this.isSpawnClear(pending.position)) {
      pending.confirmed = false
      pending.warningAt = this.elapsed + .18
      pending.readyAt = pending.warningAt + .52
      return
    }
    const enemy = this.makeUnit(pending.type, pending.position.x, pending.position.y, 'enemy')
    enemy.disabled = .32
    this.enemies.push(enemy)
    this.waveDeployed += 1
    this.spawnSignals.push({ x: pending.position.x, y: pending.position.y, type: pending.type, life: .72, maxLife: .72 })
    this.patrolRoutes.set(enemy.id, this.createPatrolRoute(enemy))
    this.pendingEnemySpawns.shift()
  }

  /** 根据关卡通路筛选并轮换出生锚点，同一批敌军优先保持 128 像素以上间距。 */
  private getWaveSpawnPositions(count: number): Point[] {
    const valid = this.getReachableSpawnCandidates()
    const ordered = valid.map((_, index) => valid[(index + (this.wave * 3 + this.levelId * 2)) % valid.length])
    const selected: Point[] = []
    for (const minDistance of [128, 104, 82]) {
      for (const point of ordered) {
        if (selected.length >= count) break
        if (selected.some((chosen) => Math.hypot(chosen.x - point.x, chosen.y - point.y) < minDistance)) continue
        selected.push(point)
      }
      if (selected.length >= count) break
    }
    return selected
  }

  private getReachableSpawnCandidates() {
    const gridCandidates: Point[] = []
    // 锚点因各关附加墙体而不可达时，补充从通行网格中筛出的远端位置；不会把单位生到玩家身边或墙内。
    for (let y = 66; y < WORLD_H - 48; y += 66) {
      for (let x = 66; x < WORLD_W - 48; x += 66) {
        if (Math.hypot(x - PLAYER_SPAWN.x, y - PLAYER_SPAWN.y) >= 360) gridCandidates.push({ x, y })
      }
    }
    return [...enemySpawnAnchors, ...gridCandidates].filter((point) => this.isOpen(point, 30) && this.findGridPath(PLAYER_SPAWN, point))
  }

  private isSpawnClear(point: Point) {
    return this.isOpen(point, 30) && Math.hypot(point.x - this.player.x, point.y - this.player.y) >= 360 && this.nearestEnemyDistance(point) >= 118
  }

  /** 只在预警开始前选择实际可用的最终坐标，保证随后不会因点位替换而产生视觉偏移。 */
  private findClearSpawn(preferred: Point) {
    const candidates = [preferred, ...this.getReachableSpawnCandidates()]
      .filter((point, index, source) => source.findIndex((item) => item.x === point.x && item.y === point.y) === index)
      .filter((point) => this.isSpawnClear(point))
    if (candidates.length === 0) return null
    return candidates.reduce((best, candidate) => this.nearestEnemyDistance(candidate) > this.nearestEnemyDistance(best) ? candidate : best)
  }

  private nearestEnemyDistance(point: Point, ignored?: Unit) {
    const others = this.enemies.filter((enemy) => enemy !== ignored)
    if (others.length === 0) return Number.POSITIVE_INFINITY
    return Math.min(...others.map((enemy) => Math.hypot(enemy.x - point.x, enemy.y - point.y)))
  }

  private getWaveUnits(plan: EnemyType[]) {
    const waveSize = Math.max(3, Math.ceil(plan.length / 3))
    const start = (this.wave - 1) * waveSize
    return plan.slice(start, start + waveSize)
  }

  private hasAnotherCampaignWave() {
    const level = getLevel(this.levelId)
    const waveSize = Math.max(3, Math.ceil(level.enemyPlan.length / 3))
    return this.wave * waveSize < level.enemyPlan.length
  }

  private createWalls(levelId: number): Wall[] {
    return getWallLayout(levelId).map((wall) => ({ ...wall, hp: wall.steel ? 999 : 2, maxHp: wall.steel ? 999 : 2 }))
  }

  private loop = (time: number) => {
    const dt = Math.min((time - this.last) / 1000 || 0, 0.04)
    this.last = time
    if (!this.paused && !this.ended) this.update(dt)
    this.render()
    this.raf = requestAnimationFrame(this.loop)
  }

  private update(dt: number) {
    this.elapsed += dt
    this.deployPendingEnemies()
    this.updatePlayer(dt)
    this.updateEnemies(dt)
    this.updateShells(dt)
    this.particles = this.particles.filter((particle) => {
      particle.life -= dt
      particle.x += particle.vx * dt
      particle.y += particle.vy * dt
      particle.vy += 90 * dt
      return particle.life > 0
    })
    this.explosions = this.explosions.filter((explosion) => {
      explosion.life -= dt
      return explosion.life > 0
    })
    this.spawnSignals = this.spawnSignals.filter((signal) => {
      signal.life -= dt
      return signal.life > 0
    })
    if (this.weaponSignal) {
      this.weaponSignal.life -= dt
      if (this.weaponSignal.life <= 0) this.weaponSignal = null
    }
    this.shake = Math.max(0, this.shake - dt * 3.8)
    this.player.flash = Math.max(0, this.player.flash - dt)
    if (this.player.hp <= 0) this.finish(false, 'WGD-01 已失去响应')
    if (this.enemies.length === 0 && this.pendingEnemySpawns.length === 0 && !this.ended) {
      if (this.pendingWaveAt !== null && this.elapsed >= this.pendingWaveAt) {
        this.wave += 1
        this.pendingWaveAt = null
        this.spawnWave()
        this.emitSnapshot(`${getLevel(this.levelId).battleLine} · 第 ${this.wave} 波敌军进入战场`)
      } else if (this.pendingWaveAt === null) {
        if (this.levelId === 6 || this.hasAnotherCampaignWave()) {
          this.pendingWaveAt = this.elapsed + 1.45
          this.emitSnapshot(getLevel(this.levelId).regroupLine)
        } else {
          this.finish(true, '区域权限恢复')
        }
      }
    }
    if (this.elapsed - this.snapshotAt > 0.15) this.emitSnapshot('')
  }

  private updatePlayer(dt: number) {
    let vx = 0
    let vy = 0
    if (this.keys.has('w') || this.keys.has('arrowup')) vy -= 1
    if (this.keys.has('s') || this.keys.has('arrowdown')) vy += 1
    if (this.keys.has('a') || this.keys.has('arrowleft')) vx -= 1
    if (this.keys.has('d') || this.keys.has('arrowright')) vx += 1
    const length = Math.hypot(vx, vy) || 1
    const previous = { x: this.player.x, y: this.player.y }
    if (vx || vy) {
      this.player.x += (vx / length) * this.player.speed * dt
      this.player.y += (vy / length) * this.player.speed * dt
    }
    this.player.angle = Math.atan2(this.pointer.y - this.player.y, this.pointer.x - this.player.x)
    this.keepInBounds(this.player)
    if (this.hitsWall(this.player.x, this.player.y, 30)) Object.assign(this.player, previous)
    const rawVelocity = { x: (this.player.x - previous.x) / Math.max(dt, .001), y: (this.player.y - previous.y) / Math.max(dt, .001) }
    this.playerVelocity.x = this.playerVelocity.x * .58 + rawVelocity.x * .42
    this.playerVelocity.y = this.playerVelocity.y * .58 + rawVelocity.y * .42
    this.player.cooldown = Math.max(0, this.player.cooldown - dt)
    if (this.pointer.firing && this.player.cooldown <= 0) this.fire(this.player, this.weapon)
  }

  private updateEnemies(dt: number) {
    this.enemies.forEach((enemy) => {
      enemy.cooldown = Math.max(0, enemy.cooldown - dt)
      enemy.disabled = Math.max(0, enemy.disabled - dt)
      enemy.flash = Math.max(0, enemy.flash - dt)
      if (enemy.disabled > 0) return
      const playerDistance = Math.hypot(enemy.x - this.player.x, enemy.y - this.player.y)
      const alertRadius = enemy.type === 'scout' ? 400 : enemy.type === 'heavy' ? 325 : enemy.type === 'laser' ? 430 : 365
      const dodgeDestination = playerDistance <= alertRadius + 120 ? this.findDodgeDestination(enemy) : null
      if (dodgeDestination) {
        this.dodgeEnemy(enemy, dodgeDestination, dt)
        return
      }
      if (playerDistance > alertRadius) {
        const patrolSeparation = this.findSeparationDestination(enemy)
        if (patrolSeparation) this.dodgeEnemy(enemy, patrolSeparation, dt)
        else this.patrolEnemy(enemy, dt)
        return
      }
      const target = this.player
      const enemyWeapon = this.getEnemyWeapon(enemy)
      const projectileSpeed = this.getProjectileSpeed(enemyWeapon)
      const lead = Math.min(.62, playerDistance / projectileSpeed)
      const aimX = this.player.x + this.playerVelocity.x * lead
      const aimY = this.player.y + this.playerVelocity.y * lead
      const distance = Math.hypot(target.x - enemy.x, target.y - enemy.y)
      const fireRange = enemy.type === 'laser' ? 520 : enemy.type === 'heavy' ? 405 : enemy.type === 'scatter' ? 330 : enemy.type === 'ricochet' ? 410 : enemy.type === 'scout' ? 375 : 430
      const hasClearShot = this.hasClearShot(enemy, { x: aimX, y: aimY })
      const inFiringRange = distance <= fireRange && distance >= 118
      const canFire = (enemyWeapon === 'laser' || hasClearShot) && inFiringRange
      const profile = this.getTacticalProfile(enemy)
      const separation = this.findSeparationDestination(enemy)
      const outOfPreferredRange = distance < profile.minRange || distance > profile.maxRange

      if (!canFire || outOfPreferredRange || separation) {
        const tacticalPoint = this.findTacticalPosition(enemy, { x: aimX, y: aimY }, profile)
        const firingPoint = enemyWeapon !== 'laser' ? this.findFiringPoint(enemy, { x: aimX, y: aimY }, fireRange) : null
        const destination = separation ?? tacticalPoint ?? firingPoint ?? { x: aimX, y: aimY }
        this.moveEnemyToward(enemy, destination, dt)
      } else {
        enemy.angle = Math.atan2(aimY - enemy.y, aimX - enemy.x)
      }
      if (canFire && !separation && enemy.cooldown <= 0) this.fire(enemy, enemyWeapon)
    })
  }

  private getEnemyWeapon(enemy: Unit): ProjectileKind {
    if (enemy.type === 'laser') return 'laser'
    if (enemy.type === 'scatter') return 'scatter'
    if (enemy.type === 'ricochet') return 'ricochet'
    return 'cannon'
  }

  private getProjectileSpeed(weapon: ProjectileKind) {
    if (weapon === 'laser') return 820
    if (weapon === 'scatter') return 410
    if (weapon === 'ricochet') return 360
    if (weapon === 'grenade') return 400
    if (weapon === 'pulse') return 380
    return 520
  }

  private getTacticalProfile(enemy: Unit): TacticalProfile {
    if (enemy.type === 'scout') return { preferredRange: 260, minRange: 175, maxRange: 345, flankAngle: 1.05, requiresLine: true }
    if (enemy.type === 'heavy') return { preferredRange: 350, minRange: 265, maxRange: 420, flankAngle: 0.16, requiresLine: true }
    if (enemy.type === 'laser') return { preferredRange: 445, minRange: 330, maxRange: 520, flankAngle: 0.5, requiresLine: false }
    if (enemy.type === 'scatter') return { preferredRange: 245, minRange: 155, maxRange: 315, flankAngle: 0.58, requiresLine: true }
    if (enemy.type === 'ricochet') return { preferredRange: 335, minRange: 235, maxRange: 420, flankAngle: 0.72, requiresLine: true }
    return { preferredRange: 315, minRange: 220, maxRange: 410, flankAngle: 0.32, requiresLine: true }
  }

  private createPatrolRoute(enemy: Unit): PatrolRoute {
    const seed = [...enemy.id].reduce((total, char) => total + char.charCodeAt(0), 0)
    const direction = seed % 2 === 0 ? 1 : -1
    const stride = enemy.type === 'scout' ? 244 : enemy.type === 'heavy' ? 176 : 210
    const offsets = Array.from({ length: 16 }, (_, index) => {
      const angle = (index / 16) * TAU + direction * .28
      const distance = stride * (index % 3 === 0 ? 1.36 : index % 3 === 1 ? .88 : 1.1)
      return { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance }
    })
    const points: Point[] = []
    for (const offset of offsets) {
      const point = { x: Math.max(48, Math.min(WORLD_W - 48, enemy.x + offset.x)), y: Math.max(48, Math.min(WORLD_H - 48, enemy.y + offset.y)) }
      const path = this.isOpen(point, 30) ? this.findGridPath({ x: enemy.x, y: enemy.y }, point) : null
      if (!path || path.length < 2 || points.some((chosen) => Math.hypot(chosen.x - point.x, chosen.y - point.y) < 72)) continue
      points.push(point)
      if (points.length === 4) break
    }
    if (points.length < 3) {
      const globalPoints = this.getReachableSpawnCandidates()
        .filter((point) => Math.hypot(point.x - enemy.x, point.y - enemy.y) > 220)
        .sort((a, b) => ((a.x * 17 + a.y * 11 + seed) % 997) - ((b.x * 17 + b.y * 11 + seed) % 997))
      for (const point of globalPoints) {
        const path = this.isOpen(point, 30) ? this.findGridPath({ x: enemy.x, y: enemy.y }, point) : null
        if (!path || path.length < 5 || points.some((chosen) => Math.hypot(chosen.x - point.x, chosen.y - point.y) < 140)) continue
        points.push(point)
        if (points.length === 4) break
      }
    }
    return { points: points.length > 0 ? points : [{ x: enemy.x, y: enemy.y }], index: 0, stalledFor: 0, lastPosition: { x: enemy.x, y: enemy.y } }
  }

  private patrolEnemy(enemy: Unit, dt: number) {
    let route = this.patrolRoutes.get(enemy.id)
    if (!route) {
      route = this.createPatrolRoute(enemy)
      this.patrolRoutes.set(enemy.id, route)
    }
    const destination = route.points[route.index]
    if (!destination) return
    const distance = Math.hypot(destination.x - enemy.x, destination.y - enemy.y)
    if (distance < 34) {
      route.index = (route.index + 1) % route.points.length
      route.stalledFor = 0
      route.lastPosition = { x: enemy.x, y: enemy.y }
      return
    }
    const moved = this.moveEnemyToward(enemy, destination, dt)
    const displacement = Math.hypot(enemy.x - route.lastPosition.x, enemy.y - route.lastPosition.y)
    route.lastPosition = { x: enemy.x, y: enemy.y }
    route.stalledFor = moved && displacement > .45 ? 0 : route.stalledFor + dt
    if (route.stalledFor < .52) return
    // 路径持续受阻时先安全侧移，再抛弃旧目标和缓存路径，防止墙角原地转向。
    const recovery = this.findPatrolRecoveryPoint(enemy)
    if (recovery) {
      enemy.x = recovery.x
      enemy.y = recovery.y
      enemy.angle = Math.atan2(recovery.y - route.lastPosition.y, recovery.x - route.lastPosition.x)
    }
    this.enemyRoutes.delete(enemy.id)
    this.patrolRoutes.set(enemy.id, this.createPatrolRoute(enemy))
  }

  private findPatrolRecoveryPoint(enemy: Unit) {
    const seed = [...enemy.id].reduce((total, char) => total + char.charCodeAt(0), 0)
    const candidates: Point[] = []
    for (const distance of [72, 98, 124]) {
      for (let index = 0; index < 8; index += 1) {
        const angle = ((index + seed % 8) / 8) * TAU
        const point = { x: enemy.x + Math.cos(angle) * distance, y: enemy.y + Math.sin(angle) * distance }
        if (!this.isOpen(point, 30) || this.hitsEnemyUnit(point.x, point.y, 32, enemy) || this.lineHitsWall(enemy, point, 24)) continue
        candidates.push(point)
      }
    }
    if (candidates.length === 0) return null
    return candidates.reduce((best, candidate) => this.nearestEnemyDistance(candidate, enemy) > this.nearestEnemyDistance(best, enemy) ? candidate : best)
  }

  private findTacticalPosition(enemy: Unit, target: Point, profile: TacticalProfile) {
    const baseAngle = Math.atan2(enemy.y - target.y, enemy.x - target.x)
    const seed = [...enemy.id].reduce((total, char) => total + char.charCodeAt(0), 0)
    const direction = seed % 2 === 0 ? 1 : -1
    const flanks = [profile.flankAngle * direction, -profile.flankAngle * direction, profile.flankAngle * .45 * direction, -profile.flankAngle * .45 * direction, 0]
    const ranges = [profile.preferredRange, profile.preferredRange - 44, profile.preferredRange + 44]
    let best: { point: Point; score: number } | null = null
    for (const flank of flanks) {
      for (const range of ranges) {
        const candidate = { x: target.x + Math.cos(baseAngle + flank) * range, y: target.y + Math.sin(baseAngle + flank) * range }
        if (!this.isOpen(candidate, 30)) continue
        if (profile.requiresLine && this.lineHitsWall(candidate, target, 5)) continue
        const path = this.findGridPath({ x: enemy.x, y: enemy.y }, candidate)
        if (!path) continue
        const nearbyAllies = this.enemies.filter((ally) => ally !== enemy && Math.hypot(ally.x - candidate.x, ally.y - candidate.y) < 92).length
        const score = path.length * 18 + nearbyAllies * 105 + Math.abs(range - profile.preferredRange)
        if (!best || score < best.score) best = { point: candidate, score }
      }
    }
    return best?.point ?? null
  }

  private findSeparationDestination(enemy: Unit) {
    const closeAllies = this.enemies.filter((ally) => ally !== enemy && Math.hypot(ally.x - enemy.x, ally.y - enemy.y) < 108)
    if (closeAllies.length === 0) return null
    let dx = 0
    let dy = 0
    closeAllies.forEach((ally) => {
      const distance = Math.max(1, Math.hypot(enemy.x - ally.x, enemy.y - ally.y))
      dx += (enemy.x - ally.x) / distance
      dy += (enemy.y - ally.y) / distance
    })
    const length = Math.hypot(dx, dy) || 1
    const baseAngle = Math.atan2(dy / length, dx / length)
    const candidates = [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2, Math.PI]
      .map((offset) => ({ x: enemy.x + Math.cos(baseAngle + offset) * 118, y: enemy.y + Math.sin(baseAngle + offset) * 118 }))
      .filter((candidate) => this.isOpen(candidate, 30) && !this.hitsEnemyUnit(candidate.x, candidate.y, 32, enemy))
    if (candidates.length === 0) return null
    return candidates.reduce((best, candidate) => this.nearestEnemyDistance(candidate, enemy) > this.nearestEnemyDistance(best, enemy) ? candidate : best)
  }

  private findDodgeDestination(enemy: Unit) {
    let best: { point: Point; safety: number } | null = null
    for (const shell of this.shells) {
      if (shell.team !== 'player') continue
      const velocitySquared = shell.vx * shell.vx + shell.vy * shell.vy
      if (velocitySquared < 1) continue
      const relativeX = enemy.x - shell.x
      const relativeY = enemy.y - shell.y
      const timeToClosest = (relativeX * shell.vx + relativeY * shell.vy) / velocitySquared
      if (timeToClosest < 0.06 || timeToClosest > 0.92) continue
      const closest = { x: shell.x + shell.vx * timeToClosest, y: shell.y + shell.vy * timeToClosest }
      const threatRadius = shell.weapon === 'grenade' ? shell.radius + 34 : shell.weapon === 'pulse' ? shell.radius * .7 : 58
      if (Math.hypot(enemy.x - closest.x, enemy.y - closest.y) > threatRadius) continue
      const speed = Math.sqrt(velocitySquared)
      const lateral = { x: -shell.vy / speed, y: shell.vx / speed }
      const forward = { x: shell.vx / speed, y: shell.vy / speed }
      const candidates = [
        { x: enemy.x + lateral.x * 104, y: enemy.y + lateral.y * 104 },
        { x: enemy.x - lateral.x * 104, y: enemy.y - lateral.y * 104 },
        { x: enemy.x - forward.x * 76, y: enemy.y - forward.y * 76 },
      ]
      for (const candidate of candidates) {
        if (!this.isOpen(candidate, 30)) continue
        const safety = Math.hypot(candidate.x - closest.x, candidate.y - closest.y)
        if (!best || safety > best.safety) best = { point: candidate, safety }
      }
    }
    return best?.point ?? null
  }

  private dodgeEnemy(enemy: Unit, destination: Point, dt: number) {
    const angle = Math.atan2(destination.y - enemy.y, destination.x - enemy.x)
    const distance = Math.hypot(destination.x - enemy.x, destination.y - enemy.y)
    const speed = enemy.speed * (enemy.type === 'scout' ? 2.05 : 1.72)
    const step = Math.min(distance, speed * dt)
    const previous = { x: enemy.x, y: enemy.y }
    enemy.x += Math.cos(angle) * step
    enemy.y += Math.sin(angle) * step
    enemy.angle = angle
    this.keepInBounds(enemy)
    if (this.hitsWall(enemy.x, enemy.y, 28) || this.hitsEnemyUnit(enemy.x, enemy.y, 32, enemy, previous)) {
      Object.assign(enemy, previous)
      this.enemyRoutes.delete(enemy.id)
    }
  }

  private hasClearShot(enemy: Unit, target: Point) {
    const angle = Math.atan2(target.y - enemy.y, target.x - enemy.x)
    const muzzle = { x: enemy.x + Math.cos(angle) * 38, y: enemy.y + Math.sin(angle) * 38 }
    return !this.lineHitsWall(muzzle, target, 5)
  }

  private lineHitsWall(start: Point, end: Point, padding = 0) {
    const distance = Math.hypot(end.x - start.x, end.y - start.y)
    const steps = Math.max(1, Math.ceil(distance / 10))
    for (let step = 1; step < steps; step += 1) {
      const t = step / steps
      const x = start.x + (end.x - start.x) * t
      const y = start.y + (end.y - start.y) * t
      if (this.walls.some((wall) => x >= wall.x - padding && x <= wall.x + wall.w + padding && y >= wall.y - padding && y <= wall.y + wall.h + padding)) return true
    }
    return false
  }

  private findFiringPoint(enemy: Unit, target: Point, range: number) {
    const preferred = Math.max(205, range - 72)
    let best: { point: Point; steps: number } | null = null
    for (let index = 0; index < 12; index += 1) {
      const angle = (index / 12) * TAU
      const candidate = { x: target.x + Math.cos(angle) * preferred, y: target.y + Math.sin(angle) * preferred }
      if (!this.isOpen(candidate, 30) || this.lineHitsWall(candidate, target, 5)) continue
      const path = this.findGridPath({ x: enemy.x, y: enemy.y }, candidate)
      if (path && (!best || path.length < best.steps)) best = { point: candidate, steps: path.length }
    }
    return best?.point ?? null
  }

  private moveEnemyToward(enemy: Unit, destination: Point, dt: number) {
    const route = this.getEnemyRoute(enemy, destination)
    const waypoint = route[0] ?? destination
    const angle = Math.atan2(waypoint.y - enemy.y, waypoint.x - enemy.x)
    const speed = enemy.speed * (enemy.type === 'scout' && Math.sin(this.elapsed * 1.4 + enemy.x) > .72 ? 1.45 : 1)
    const previous = { x: enemy.x, y: enemy.y }
    enemy.x += Math.cos(angle) * speed * dt
    enemy.y += Math.sin(angle) * speed * dt
    enemy.angle = angle
    this.keepInBounds(enemy)
    if (this.hitsWall(enemy.x, enemy.y, 28) || this.hitsEnemyUnit(enemy.x, enemy.y, 32, enemy, previous)) {
      Object.assign(enemy, previous)
      this.enemyRoutes.delete(enemy.id)
      let escaped = false
      const turn = enemy.id.charCodeAt(enemy.id.length - 1) % 2 === 0 ? 1 : -1
      for (const escapeAngle of [angle + turn * Math.PI / 2, angle - turn * Math.PI / 2, angle + Math.PI]) {
        const candidate = {
          x: previous.x + Math.cos(escapeAngle) * speed * dt * 1.6,
          y: previous.y + Math.sin(escapeAngle) * speed * dt * 1.6,
        }
        candidate.x = Math.max(30, Math.min(WORLD_W - 30, candidate.x))
        candidate.y = Math.max(30, Math.min(WORLD_H - 30, candidate.y))
        if (!this.hitsWall(candidate.x, candidate.y, 28) && !this.hitsEnemyUnit(candidate.x, candidate.y, 32, enemy, previous)) {
          enemy.x = candidate.x
          enemy.y = candidate.y
          enemy.angle = escapeAngle
          escaped = true
          break
        }
      }
      return escaped
    }
    return Math.hypot(enemy.x - previous.x, enemy.y - previous.y) > .45
  }

  private getEnemyRoute(enemy: Unit, destination: Point) {
    const key = `${Math.round(destination.x / 64)}:${Math.round(destination.y / 64)}`
    let route = this.enemyRoutes.get(enemy.id)
    if (!route || route.key !== key || route.expiresAt < this.elapsed || route.points.length === 0) {
      const path = this.findGridPath({ x: enemy.x, y: enemy.y }, destination)
      route = { key, expiresAt: this.elapsed + .7, points: path?.slice(1) ?? [destination] }
      this.enemyRoutes.set(enemy.id, route)
    }
    while (route.points.length > 1 && Math.hypot(enemy.x - route.points[0].x, enemy.y - route.points[0].y) < 26) route.points.shift()
    return route.points
  }

  private findGridPath(start: Point, end: Point) {
    const cell = 44
    const cols = Math.floor(WORLD_W / cell)
    const rows = Math.floor(WORLD_H / cell)
    const toCell = (point: Point) => ({ col: Math.max(0, Math.min(cols - 1, Math.floor(point.x / cell))), row: Math.max(0, Math.min(rows - 1, Math.floor(point.y / cell))) })
    const toPoint = (col: number, row: number): Point => ({ x: col * cell + cell / 2, y: row * cell + cell / 2 })
    const nearestOpen = (origin: Point) => {
      const initial = toCell(origin)
      for (let radius = 0; radius < 5; radius += 1) {
        for (let row = initial.row - radius; row <= initial.row + radius; row += 1) {
          for (let col = initial.col - radius; col <= initial.col + radius; col += 1) {
            if (col < 0 || row < 0 || col >= cols || row >= rows || (radius > 0 && Math.abs(col - initial.col) !== radius && Math.abs(row - initial.row) !== radius)) continue
            if (this.isOpen(toPoint(col, row), 30)) return { col, row }
          }
        }
      }
      return null
    }
    const source = nearestOpen(start)
    const destination = nearestOpen(end)
    if (!source || !destination) return null
    const index = (col: number, row: number) => row * cols + col
    const sourceIndex = index(source.col, source.row)
    const destinationIndex = index(destination.col, destination.row)
    const queue = [source]
    const parent = new Int32Array(cols * rows).fill(-1)
    parent[sourceIndex] = sourceIndex
    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const current = queue[cursor]
      const currentIndex = index(current.col, current.row)
      if (currentIndex === destinationIndex) break
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const col = current.col + dx
        const row = current.row + dy
        if (col < 0 || row < 0 || col >= cols || row >= rows) continue
        const nextIndex = index(col, row)
        if (parent[nextIndex] !== -1 || !this.isOpen(toPoint(col, row), 30)) continue
        parent[nextIndex] = currentIndex
        queue.push({ col, row })
      }
    }
    if (parent[destinationIndex] === -1) return null
    const points: Point[] = []
    for (let current = destinationIndex; current !== sourceIndex; current = parent[current]) points.push(toPoint(current % cols, Math.floor(current / cols)))
    points.push(toPoint(source.col, source.row))
    return points.reverse()
  }

  private isOpen(point: Point, radius: number) {
    return point.x >= radius && point.x <= WORLD_W - radius && point.y >= radius && point.y <= WORLD_H - radius && !this.hitsWall(point.x, point.y, radius)
  }

  private hitsEnemyUnit(x: number, y: number, radius: number, ignored?: Unit, from?: Point) {
    return this.enemies.some((enemy) => {
      if (enemy === ignored) return false
      const nextDistance = Math.hypot(enemy.x - x, enemy.y - y)
      if (nextDistance >= radius * 2) return false
      // 已经重叠的单位只要在拉开距离，就允许继续脱离，避免彼此卡在同一格。
      if (from && nextDistance > Math.hypot(enemy.x - from.x, enemy.y - from.y) + .2) return false
      return true
    })
  }

  private fire(unit: Unit, weapon: ProjectileKind) {
    const isPlayer = unit.team === 'player'
    const info = weapon === 'laser'
      ? { speed: 820, damage: 1, baseDamage: 4, radius: 10, cooldown: 3.5, ttl: 1.0, maxBounces: 0, piercesWalls: true }
      : weapon === 'scatter'
        ? { speed: 410, damage: 1, baseDamage: 1, radius: 10, cooldown: 3.65, ttl: 1.48, maxBounces: 0, piercesWalls: false }
        : weapon === 'ricochet'
          ? { speed: 360, damage: 1, baseDamage: 3, radius: 12, cooldown: 3.45, ttl: 2.65, maxBounces: 2, piercesWalls: false }
          : weapon === 'grenade'
      ? { speed: 400, damage: 2, baseDamage: 0, radius: 58, cooldown: 0.86, ttl: 2.35 }
      : weapon === 'pulse'
        ? { speed: 380, damage: 0, baseDamage: 0, radius: 100, cooldown: 1.25, ttl: 2.45 }
        : { speed: 520, damage: 1, baseDamage: isPlayer ? 0 : unit.type === 'heavy' ? 8 : unit.type === 'scout' ? 2 : 3, radius: 18, cooldown: isPlayer ? 0.32 : unit.type === 'heavy' ? 3 : unit.type === 'scout' ? 2.4 : 2.8, ttl: 2.35 }
    unit.cooldown = info.cooldown
    const offset = 34
    const angles = weapon === 'scatter' ? [-0.19, 0, 0.19] : [0]
    angles.forEach((spread) => {
      const angle = unit.angle + spread
      this.shells.push({
        x: unit.x + Math.cos(angle) * offset,
        y: unit.y + Math.sin(angle) * offset,
        vx: Math.cos(angle) * info.speed,
        vy: Math.sin(angle) * info.speed,
        team: unit.team,
        weapon,
        ttl: info.ttl ?? 1.75,
        damage: info.damage,
        baseDamage: info.baseDamage,
        radius: info.radius,
        bounces: 0,
        maxBounces: info.maxBounces ?? 0,
        piercesWalls: info.piercesWalls ?? false,
      })
    })
    this.onSound?.('fire')
  }

  private updateShells(dt: number) {
    this.shells = this.shells.filter((shell) => {
      shell.ttl -= dt
      const previous = { x: shell.x, y: shell.y }
      shell.x += shell.vx * dt
      shell.y += shell.vy * dt
      if (shell.ttl <= 0) return false
      const bouncedAtBoundary = shell.x < 0 || shell.x > WORLD_W || shell.y < 0 || shell.y > WORLD_H
      if (bouncedAtBoundary) {
        if (shell.weapon !== 'ricochet' || shell.bounces >= shell.maxBounces) return false
        if (shell.x < 0 || shell.x > WORLD_W) shell.vx *= -1
        if (shell.y < 0 || shell.y > WORLD_H) shell.vy *= -1
        shell.x = Math.max(2, Math.min(WORLD_W - 2, shell.x))
        shell.y = Math.max(2, Math.min(WORLD_H - 2, shell.y))
        shell.bounces += 1
        this.burst(shell.x, shell.y, '#c89cff', 5)
      }
      const wall = this.walls.find((item) => this.pointInRect(shell.x, shell.y, item))
      if (wall) {
        if (shell.piercesWalls) {
          this.burst(shell.x, shell.y, '#75e3f2', 4)
          return true
        }
        if (shell.weapon === 'ricochet' && shell.bounces < shell.maxBounces) {
          const hitSide = previous.x <= wall.x || previous.x >= wall.x + wall.w
          if (hitSide) shell.vx *= -1
          else shell.vy *= -1
          shell.x = previous.x
          shell.y = previous.y
          shell.bounces += 1
          this.burst(shell.x, shell.y, '#c89cff', 7)
          return true
        }
        if (shell.weapon === 'grenade' && !wall.steel) {
          wall.hp -= 1
          this.shake = Math.max(this.shake, .12)
          this.burst(shell.x, shell.y, wall.hp <= 0 ? '#e8b069' : '#f2d4a4', wall.hp <= 0 ? 22 : 9)
          this.onSound?.(wall.hp <= 0 ? 'break' : 'hit')
          if (wall.hp <= 0) this.walls = this.walls.filter((item) => item !== wall)
        } else this.burst(shell.x, shell.y, wall.steel ? '#a5bac0' : '#cf8a64', 7)
        return false
      }
      if (shell.team === 'player') {
        const target = this.enemies.find((enemy) => Math.hypot(enemy.x - shell.x, enemy.y - shell.y) < 34)
        if (target) {
          if (shell.weapon === 'pulse') {
            this.enemies.forEach((enemy) => {
              if (Math.hypot(enemy.x - shell.x, enemy.y - shell.y) < shell.radius) enemy.disabled = 1.4
            })
            this.burst(shell.x, shell.y, '#76e3e8', 26)
          } else {
            const affected = shell.weapon === 'grenade'
              ? this.enemies.filter((enemy) => Math.hypot(enemy.x - shell.x, enemy.y - shell.y) < shell.radius)
              : [target]
            affected.forEach((enemy) => this.damageEnemy(enemy, shell.damage))
            this.burst(shell.x, shell.y, shell.weapon === 'grenade' ? '#f0ad5c' : '#ffe7a3', shell.weapon === 'grenade' ? 22 : 9)
          }
          return false
        }
      } else {
        if (Math.hypot(this.player.x - shell.x, this.player.y - shell.y) < 36) {
          this.player.hp -= shell.damage
          this.player.flash = 0.3
          this.shake = Math.max(this.shake, .2)
          this.burst(shell.x, shell.y, '#ffcf90', 14)
          this.onSound?.('alarm')
          return false
        }
      }
      return true
    })
  }

  private damageEnemy(enemy: Unit, damage: number) {
    enemy.hp -= damage
    enemy.flash = 0.22
    this.onSound?.('hit')
    if (enemy.hp <= 0) {
      this.destroyed += 1
      this.enemies = this.enemies.filter((item) => item !== enemy)
      const heavy = enemy.type === 'heavy'
      this.shake = Math.max(this.shake, heavy ? .3 : .12)
      this.explosions.push({ x: enemy.x, y: enemy.y, life: heavy ? 0.72 : 0.5, maxLife: heavy ? 0.72 : 0.5, maxRadius: heavy ? 82 : 58, heavy })
      this.burst(enemy.x, enemy.y, heavy ? '#ff8a3d' : '#e45b35', heavy ? 48 : 30)
      this.onSound?.('explosion')
    }
  }

  private hitsWall(x: number, y: number, radius: number) {
    return this.walls.some((wall) => x + radius > wall.x && x - radius < wall.x + wall.w && y + radius > wall.y && y - radius < wall.y + wall.h)
  }

  private pointInRect(x: number, y: number, rect: Wall) {
    return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h
  }

  private keepInBounds(unit: Unit) {
    unit.x = Math.max(30, Math.min(WORLD_W - 30, unit.x))
    unit.y = Math.max(30, Math.min(WORLD_H - 30, unit.y))
  }

  private burst(x: number, y: number, color: string, count: number) {
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * TAU
      const speed = 55 + Math.random() * 190
      this.particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 0.35 + Math.random() * 0.45, maxLife: 0.8, color, size: 2 + Math.random() * 5 })
    }
  }

  private finish(won: boolean, reason: string) {
    if (this.ended) return
    this.ended = true
    this.paused = true
    this.onResult({ won, reason, levelId: this.levelId, wave: this.wave, destroyed: this.destroyed, elapsed: this.elapsed, playerHp: this.player.hp, playerMaxHp: this.player.maxHp })
  }

  private emitSnapshot(message: string) {
    this.snapshotAt = this.elapsed
    this.onSnapshot({ playerHp: this.player.hp, playerMaxHp: this.player.maxHp, enemies: this.enemies.length + this.pendingEnemySpawns.length, wave: this.wave, waveDeployed: this.waveDeployed, waveTotal: this.waveTotal, paused: this.paused, weapon: this.weapon, unlockedWeapons: this.unlockedWeapons, message, elapsed: this.elapsed })
  }

  private render() {
    const { width, height } = this.canvas
    const scale = Math.min(width / WORLD_W, height / WORLD_H)
    const offsetX = (width - WORLD_W * scale) / 2
    const offsetY = (height - WORLD_H * scale) / 2
    const ctx = this.ctx
    ctx.clearRect(0, 0, width, height)
    ctx.save()
    ctx.translate(offsetX, offsetY)
    ctx.scale(scale, scale)
    if (this.shake > 0) {
      const amplitude = this.shake * 18
      ctx.translate(Math.sin(this.elapsed * 75) * amplitude, Math.cos(this.elapsed * 94) * amplitude * .68)
    }
    const level = getLevel(this.levelId)
    ctx.fillStyle = level.night ? '#092c2a' : '#1c6b58'
    ctx.fillRect(0, 0, WORLD_W, WORLD_H)
    if (this.image.complete && this.image.naturalWidth) {
      ctx.globalAlpha = level.night ? 0.46 : 0.78
      ctx.drawImage(this.image, 0, 0, WORLD_W, WORLD_H)
      ctx.globalAlpha = 1
    }
    ctx.fillStyle = level.night ? 'rgba(3, 26, 34, .56)' : 'rgba(6, 54, 46, .12)'
    ctx.fillRect(0, 0, WORLD_W, WORLD_H)
    this.drawLangjianWatermark(ctx, Boolean(level.night))
    this.walls.forEach((wall) => this.drawWall(ctx, wall))
    this.drawThreatIndicators(ctx)
    this.drawSpawnWarnings(ctx)
    this.drawSpawnSignals(ctx)
    this.shells.forEach((shell) => this.drawShell(ctx, shell))
    this.enemies.forEach((enemy) => this.drawTank(ctx, enemy))
    this.drawTank(ctx, this.player)
    this.drawWeaponSignal(ctx)
    this.explosions.forEach((explosion) => this.drawExplosion(ctx, explosion))
    this.particles.forEach((particle) => {
      ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife)
      ctx.fillStyle = particle.color
      ctx.beginPath(); ctx.arc(particle.x, particle.y, particle.size, 0, TAU); ctx.fill()
    })
    ctx.globalAlpha = 1
    if (this.paused && !this.ended) {
      ctx.fillStyle = 'rgba(4, 30, 28, .28)'
      ctx.fillRect(0, 0, WORLD_W, WORLD_H)
    }
    ctx.restore()
  }

  /** 敌军接入前显示短暂脉冲警示，帮助玩家判断下一辆敌军的入场位置。 */
  private drawSpawnWarnings(ctx: CanvasRenderingContext2D) {
    const warnings = this.pendingEnemySpawns.slice(0, 1).filter((pending) => pending.confirmed && pending.readyAt >= this.elapsed)
    if (warnings.length === 0) return
    warnings.forEach((pending, index) => {
      const remaining = Math.max(0, pending.readyAt - this.elapsed)
      const progress = 1 - remaining / .52
      const pulse = 46 + ((this.elapsed * 3.4 + index * .8) % 1) * 22
      ctx.save()
      ctx.globalAlpha = .18 + progress * .26
      ctx.fillStyle = '#e46d57'
      ctx.beginPath(); ctx.arc(pending.position.x, pending.position.y, 34, 0, TAU); ctx.fill()
      ctx.globalAlpha = .62 + progress * .3
      ctx.strokeStyle = '#ffd276'
      ctx.lineWidth = 2.5
      ctx.setLineDash([7, 6])
      ctx.lineDashOffset = -this.elapsed * 38
      ctx.beginPath(); ctx.arc(pending.position.x, pending.position.y, pulse, 0, TAU); ctx.stroke()
      ctx.setLineDash([])
      ctx.fillStyle = '#fff1c9'
      ctx.font = '700 11px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(`信号接入 · ${pending.type.toUpperCase()}`, pending.position.x, pending.position.y - pulse - 10)
      ctx.restore()
    })
  }

  /** 接入完成后在同一最终坐标保留短暂标记，避免移动中的坦克被误判为从别处出现。 */
  private drawSpawnSignals(ctx: CanvasRenderingContext2D) {
    this.spawnSignals.forEach((signal) => {
      const progress = 1 - signal.life / signal.maxLife
      const radius = 34 + progress * 44
      ctx.save()
      ctx.globalAlpha = Math.max(0, 1 - progress) * .85
      ctx.strokeStyle = '#fff0a3'
      ctx.lineWidth = 3
      ctx.beginPath(); ctx.arc(signal.x, signal.y, radius, 0, TAU); ctx.stroke()
      ctx.globalAlpha = Math.max(0, 1 - progress) * .95
      ctx.fillStyle = '#ffce79'
      ctx.font = '700 11px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(`接入完成 · ${signal.type.toUpperCase()}`, signal.x, signal.y - radius - 9)
      ctx.restore()
    })
  }

  /** 在高危攻击范围内用不同颜色提示激光、散弹与弹射威胁。 */
  private drawThreatIndicators(ctx: CanvasRenderingContext2D) {
    this.enemies.forEach((enemy) => {
      const distance = Math.hypot(enemy.x - this.player.x, enemy.y - this.player.y)
      if (enemy.type === 'laser' && distance < 560) {
        ctx.save()
        ctx.globalAlpha = .45
        ctx.strokeStyle = '#79eff4'
        ctx.lineWidth = 2
        ctx.setLineDash([9, 7])
        ctx.lineDashOffset = -this.elapsed * 44
        ctx.beginPath(); ctx.moveTo(enemy.x, enemy.y); ctx.lineTo(this.player.x, this.player.y); ctx.stroke()
        ctx.setLineDash([])
        ctx.fillStyle = '#c7feff'; ctx.font = '700 10px sans-serif'; ctx.textAlign = 'center'
        ctx.fillText('激光锁定', this.player.x, this.player.y - 54)
        ctx.restore()
      }
      if (enemy.type === 'scatter' && distance < 330) {
        ctx.save(); ctx.globalAlpha = .32; ctx.strokeStyle = '#ffd468'; ctx.lineWidth = 2
        ctx.beginPath(); ctx.arc(enemy.x, enemy.y, 102, 0, TAU); ctx.stroke()
        ctx.fillStyle = '#ffe7a5'; ctx.font = '700 10px sans-serif'; ctx.textAlign = 'center'
        ctx.fillText('散弹近距区', enemy.x, enemy.y - 114); ctx.restore()
      }
      if (enemy.type === 'ricochet' && distance < 430) {
        ctx.save(); ctx.globalAlpha = .38; ctx.strokeStyle = '#d6a6ff'; ctx.lineWidth = 2
        ctx.setLineDash([5, 5]); ctx.beginPath(); ctx.arc(enemy.x, enemy.y, 62, 0, TAU); ctx.stroke(); ctx.setLineDash([])
        ctx.fillStyle = '#f0d7ff'; ctx.font = '700 10px sans-serif'; ctx.textAlign = 'center'
        ctx.fillText('弹射警戒', enemy.x, enemy.y - 74); ctx.restore()
      }
    })
  }

  /** 玩家切换武器后显示短暂色环，提供不遮挡瞄准的装备反馈。 */
  private drawWeaponSignal(ctx: CanvasRenderingContext2D) {
    if (!this.weaponSignal) return
    const progress = 1 - this.weaponSignal.life / this.weaponSignal.maxLife
    const color = this.weaponSignal.weapon === 'grenade' ? '#f1a34e' : this.weaponSignal.weapon === 'pulse' ? '#7ce8ef' : '#ffe79b'
    ctx.save()
    ctx.globalAlpha = Math.max(0, 1 - progress) * .82
    ctx.strokeStyle = color
    ctx.lineWidth = 3
    ctx.beginPath(); ctx.arc(this.player.x, this.player.y, 42 + progress * 34, 0, TAU); ctx.stroke()
    ctx.fillStyle = color; ctx.font = '700 10px sans-serif'; ctx.textAlign = 'center'
    ctx.fillText(this.weaponSignal.weapon === 'grenade' ? '爆破榴弹就绪' : this.weaponSignal.weapon === 'pulse' ? '战术脉冲就绪' : '训练主炮就绪', this.player.x, this.player.y - 66)
    ctx.restore()
  }

  private drawExplosion(ctx: CanvasRenderingContext2D, explosion: Explosion) {
    const progress = 1 - explosion.life / explosion.maxLife
    const fade = Math.max(0, 1 - progress)
    const radius = 10 + explosion.maxRadius * Math.min(1, progress * 1.6)
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = fade * 0.72
    ctx.fillStyle = explosion.heavy ? '#ff8b2d' : '#f26b35'
    ctx.shadowColor = '#ffb347'
    ctx.shadowBlur = 24
    ctx.beginPath(); ctx.arc(explosion.x, explosion.y, Math.max(5, radius * (1 - progress * 0.42)), 0, TAU); ctx.fill()
    ctx.globalAlpha = fade * 0.9
    ctx.strokeStyle = explosion.heavy ? '#ffd27a' : '#ffbd61'
    ctx.lineWidth = explosion.heavy ? 6 : 4
    ctx.beginPath(); ctx.arc(explosion.x, explosion.y, radius, 0, TAU); ctx.stroke()
    ctx.restore()
  }

  private drawLangjianWatermark(ctx: CanvasRenderingContext2D, night: boolean) {
    ctx.save()
    ctx.translate(WORLD_W / 2 + 55, WORLD_H / 2 + 12)
    ctx.rotate(-0.12)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.globalAlpha = night ? 0.31 : 0.30
    ctx.fillStyle = night ? '#9cd8cf' : '#0a5d52'
    ctx.font = '700 142px serif'
    ctx.shadowColor = night ? 'rgba(3, 30, 34, .65)' : 'rgba(230, 244, 224, .72)'
    ctx.shadowBlur = 3
    ctx.fillText('浪尖', 0, -10)
    ctx.shadowColor = 'transparent'
    ctx.globalAlpha = night ? 0.46 : 0.40
    ctx.strokeStyle = night ? '#d9f6e6' : '#eaf5df'
    ctx.lineWidth = 1.8
    ctx.strokeText('浪尖', 0, -10)
    ctx.globalAlpha = night ? 0.42 : 0.35
    ctx.font = '700 17px sans-serif'
    ctx.fillText('LANGJIAN · CAMPUS DEFENSE', 0, 64)
    ctx.restore()
  }

  private drawWall(ctx: CanvasRenderingContext2D, wall: Wall) {
    ctx.save()
    if (wall.steel) {
      ctx.fillStyle = 'rgba(0, 23, 22, .36)'; ctx.fillRect(wall.x + 7, wall.y + 9, wall.w, wall.h)
      ctx.fillStyle = '#172b31'; ctx.fillRect(wall.x - 3, wall.y - 3, wall.w + 6, wall.h + 6)
      ctx.fillStyle = '#40565b'; ctx.fillRect(wall.x, wall.y, wall.w, wall.h)
      ctx.fillStyle = '#789095'; ctx.fillRect(wall.x + 3, wall.y + 3, wall.w - 6, 5)
      ctx.strokeStyle = '#b8c9ca'; ctx.lineWidth = 2; ctx.strokeRect(wall.x, wall.y, wall.w, wall.h)
      const vertical = wall.h > wall.w
      const pieces = Math.max(2, Math.floor((vertical ? wall.h : wall.w) / 28))
      for (let index = 1; index < pieces; index += 1) {
        ctx.strokeStyle = 'rgba(7,21,24,.7)'; ctx.beginPath()
        if (vertical) { const y = wall.y + (wall.h / pieces) * index; ctx.moveTo(wall.x + 2, y); ctx.lineTo(wall.x + wall.w - 2, y) }
        else { const x = wall.x + (wall.w / pieces) * index; ctx.moveTo(x, wall.y + 2); ctx.lineTo(x, wall.y + wall.h - 2) }
        ctx.stroke()
      }
      ctx.fillStyle = '#202d31'
      const feet = vertical ? [[wall.x - 7, wall.y + 8], [wall.x + wall.w - 4, wall.y + wall.h - 16]] : [[wall.x + 8, wall.y - 7], [wall.x + wall.w - 16, wall.y + wall.h - 4]]
      feet.forEach(([x, y]) => ctx.fillRect(x, y, 12, 12))
      ctx.fillStyle = '#d7c477'
      for (let index = 0; index < 4; index += 1) { const x = vertical ? wall.x + wall.w / 2 : wall.x + (wall.w / 5) * (index + 1); const y = vertical ? wall.y + (wall.h / 5) * (index + 1) : wall.y + wall.h / 2; ctx.beginPath(); ctx.arc(x, y, 2.4, 0, TAU); ctx.fill() }
    } else {
      ctx.fillStyle = 'rgba(0, 23, 19, .34)'; ctx.fillRect(wall.x + 6, wall.y + 8, wall.w, wall.h)
      ctx.fillStyle = '#694033'; ctx.fillRect(wall.x - 3, wall.y - 3, wall.w + 6, wall.h + 7)
      ctx.fillStyle = wall.hp === 1 ? '#bd7658' : '#9d5140'; ctx.fillRect(wall.x, wall.y, wall.w, wall.h)
      ctx.fillStyle = '#e4ad7e'; ctx.globalAlpha = .62; ctx.fillRect(wall.x + 2, wall.y + 2, wall.w - 4, 5); ctx.globalAlpha = 1
      ctx.strokeStyle = 'rgba(78, 43, 37, .8)'; ctx.lineWidth = 1.5
      const rowHeight = 14
      for (let y = wall.y + rowHeight; y < wall.y + wall.h; y += rowHeight) { ctx.beginPath(); ctx.moveTo(wall.x, y); ctx.lineTo(wall.x + wall.w, y); ctx.stroke() }
      for (let y = wall.y; y < wall.y + wall.h; y += rowHeight) {
        const offset = Math.round((y - wall.y) / rowHeight) % 2 === 0 ? 17 : 0
        for (let x = wall.x + offset; x < wall.x + wall.w; x += 34) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, Math.min(y + rowHeight, wall.y + wall.h)); ctx.stroke() }
      }
      if (wall.hp === 1) { ctx.strokeStyle = '#332d2b'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(wall.x + wall.w * .2, wall.y + wall.h * .15); ctx.lineTo(wall.x + wall.w * .55, wall.y + wall.h * .58); ctx.lineTo(wall.x + wall.w * .36, wall.y + wall.h * .92); ctx.stroke() }
    }
    ctx.restore()
  }

  private drawTank(ctx: CanvasRenderingContext2D, unit: Unit) {
    const colors = unit.team === 'player'
      ? { body: '#0d6a55', trim: '#e1c175', track: '#163b36', top: '#2b9a79' }
      : unit.type === 'scout'
        ? { body: '#225d83', trim: '#ee9a4a', track: '#162f48', top: '#357aa7' }
        : unit.type === 'heavy'
          ? { body: '#482f37', trim: '#9d524d', track: '#24272c', top: '#6d3b43' }
          : unit.type === 'laser'
            ? { body: '#165868', trim: '#7cecf1', track: '#123743', top: '#27869a' }
            : unit.type === 'scatter'
              ? { body: '#8b5524', trim: '#f3d06b', track: '#3e2a1d', top: '#bd7c32' }
              : unit.type === 'ricochet'
                ? { body: '#523d78', trim: '#d6a7ff', track: '#29223f', top: '#7555a6' }
                : { body: '#8b3933', trim: '#e09a72', track: '#39292a', top: '#b84d41' }
    ctx.save(); ctx.translate(unit.x, unit.y); ctx.rotate(unit.angle)
    const glow = unit.disabled > 0 ? '#75e6ee' : unit.flash > 0 ? '#fff5d0' : undefined
    if (glow) { ctx.shadowColor = glow; ctx.shadowBlur = 22 }
    const scale = unit.type === 'heavy' ? 1.16 : unit.type === 'scout' ? .86 : 1
    ctx.scale(scale, scale)
    ctx.shadowColor = 'rgba(0, 18, 15, .68)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 7
    ctx.fillStyle = colors.track
    ctx.fillRect(-31, -27, 62, 15); ctx.fillRect(-31, 12, 62, 15)
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0
    ctx.fillStyle = 'rgba(255,255,255,.16)'
    for (let step = -24; step < 25; step += 12) { ctx.fillRect(step, -24, 6, 4); ctx.fillRect(step, 20, 6, 4) }
    ctx.fillStyle = colors.body
    ctx.beginPath(); ctx.moveTo(-31, -15); ctx.lineTo(-18, -25); ctx.lineTo(25, -23); ctx.lineTo(34, 0); ctx.lineTo(25, 23); ctx.lineTo(-18, 25); ctx.lineTo(-31, 15); ctx.closePath(); ctx.fill()
    ctx.strokeStyle = colors.trim; ctx.lineWidth = 2; ctx.stroke()
    ctx.fillStyle = colors.top
    ctx.beginPath(); ctx.arc(-1, 0, 17, 0, TAU); ctx.fill(); ctx.strokeStyle = 'rgba(7, 29, 26, .72)'; ctx.lineWidth = 3; ctx.stroke()
    ctx.fillStyle = colors.trim
    ctx.fillRect(9, -5, 42, 10); ctx.fillStyle = '#1b2725'; ctx.fillRect(47, -3, 13, 6)
    ctx.fillStyle = '#e9dbad'; ctx.beginPath(); ctx.arc(-1, 0, 7, 0, TAU); ctx.fill()
    if (unit.type === 'laser') { ctx.strokeStyle = '#84f2f6'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-19, -9); ctx.lineTo(21, -9); ctx.moveTo(-19, 9); ctx.lineTo(21, 9); ctx.stroke() }
    if (unit.type === 'scatter') { ctx.fillStyle = '#ffe19a'; [-8, 0, 8].forEach((y) => ctx.fillRect(29, y - 2, 11, 4)) }
    if (unit.type === 'ricochet') { ctx.strokeStyle = '#e4beff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(-2, 0, 25, 0.45, TAU - 0.45); ctx.stroke() }
    if (unit.disabled > 0) { ctx.strokeStyle = '#7ce8ef'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 34, 0, TAU); ctx.stroke() }
    ctx.restore()
    if (unit.team === 'enemy' && unit.type === 'scout') {
      ctx.save(); ctx.translate(unit.x, unit.y); ctx.strokeStyle = 'rgba(244, 156, 76, .48)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 49, 0, TAU); ctx.stroke(); ctx.restore()
    }
    if (unit.type === 'heavy' || unit.flash > 0) this.drawHealth(ctx, unit)
  }

  private drawHealth(ctx: CanvasRenderingContext2D, unit: Unit) {
    const pct = Math.max(0, unit.hp / unit.maxHp)
    ctx.save(); ctx.translate(unit.x, unit.y - 54)
    ctx.fillStyle = 'rgba(7,34,32,.82)'; ctx.fillRect(-26, -4, 52, 8)
    ctx.fillStyle = unit.team === 'player' ? '#7bd2b3' : '#d66c5c'; ctx.fillRect(-24, -2, 48 * pct, 4)
    ctx.restore()
  }

  private drawShell(ctx: CanvasRenderingContext2D, shell: Shell) {
    const color = shell.weapon === 'laser' ? '#74f0ff' : shell.weapon === 'scatter' ? '#ffd36f' : shell.weapon === 'ricochet' ? '#c79aff' : shell.weapon === 'pulse' ? '#7ce8ef' : shell.weapon === 'grenade' ? '#f1a34e' : shell.team === 'player' ? '#ffe79b' : '#f2614c'
    const angle = Math.atan2(shell.vy, shell.vx)
    ctx.save(); ctx.translate(shell.x, shell.y); ctx.rotate(angle)
    ctx.strokeStyle = color; ctx.globalAlpha = .42; ctx.lineWidth = shell.weapon === 'laser' ? 7 : shell.weapon === 'grenade' ? 5 : 3; ctx.beginPath(); ctx.moveTo(shell.weapon === 'laser' ? -54 : -26, 0); ctx.lineTo(-4, 0); ctx.stroke(); ctx.globalAlpha = 1
    ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 12
    if (shell.weapon === 'pulse') { ctx.beginPath(); ctx.arc(0, 0, 8, 0, TAU); ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.stroke() }
    else if (shell.weapon === 'laser') { ctx.fillRect(-6, -3, 18, 6) }
    else if (shell.weapon === 'ricochet') { ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.fill(); ctx.fillStyle = '#f8eaff'; ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, TAU); ctx.fill() }
    else { ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(-7, -5); ctx.lineTo(-7, 5); ctx.closePath(); ctx.fill() }
    ctx.restore()
  }
}
