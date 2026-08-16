import { useEffect, useRef, useState } from 'react'
import './App.css'
import { BattleEngine } from './game/BattleEngine'
import { emptyEndlessRecord, mergeEndlessRecord, type EndlessRecord } from './game/endlessRecord'
import { getLevel, levels } from './game/levels'
import { scoreMission } from './game/scoring'
import type { BattleResult, BattleSnapshot, Weapon } from './game/types'

type Screen = 'title' | 'select' | 'briefing' | 'battle' | 'result'

const asset = (file: string) => `${import.meta.env.BASE_URL}assets/${file}`

const emptySnapshot: BattleSnapshot = {
  playerHp: 3,
  playerMaxHp: 3,
  enemies: 0,
  wave: 1,
  waveDeployed: 0,
  waveTotal: 0,
  paused: true,
  weapon: 'cannon',
  unlockedWeapons: 1,
  message: '系统待机中',
  elapsed: 0,
}

function playTone(kind: 'fire' | 'hit' | 'break' | 'alarm' | 'select' | 'explosion') {
  try {
    const audio = new AudioContext()
    const oscillator = audio.createOscillator()
    const gain = audio.createGain()
    const tones = { fire: 180, hit: 310, break: 120, alarm: 92, select: 420, explosion: 78 }
    const isExplosion = kind === 'explosion'
    oscillator.type = kind === 'alarm' || isExplosion ? 'sawtooth' : kind === 'select' ? 'sine' : 'square'
    oscillator.frequency.value = tones[kind]
    gain.gain.setValueAtTime(isExplosion ? 0.06 : 0.025, audio.currentTime)
    if (isExplosion) oscillator.frequency.exponentialRampToValueAtTime(32, audio.currentTime + 0.28)
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + (isExplosion ? 0.34 : 0.12))
    oscillator.connect(gain).connect(audio.destination)
    oscillator.start(); oscillator.stop(audio.currentTime + (isExplosion ? 0.36 : 0.14))
  } catch {
    // 浏览器拒绝音频上下文时保持静默，不影响游戏。
  }
}

const enemyGuide = [
  { key: 'standard', name: '标准单位', note: '稳定直射，适合练习走位', color: '#df7561' },
  { key: 'scout', name: '侦察单位', note: '高速绕侧，警戒范围更广', color: '#5aa1d3' },
  { key: 'heavy', name: '重装单位', note: '高血量、火力沉重', color: '#b45b60' },
  { key: 'laser', name: '激光单位', note: '穿墙直线攻击，注意青色锁线', color: '#77e7ee' },
  { key: 'scatter', name: '散弹单位', note: '近距离危险，避开黄色范围', color: '#f2c65a' },
  { key: 'ricochet', name: '弹射单位', note: '炮弹借墙反弹，注意紫色警戒', color: '#c99cf4' },
]

function loadEndlessRecord(): EndlessRecord {
  try {
    const parsed = JSON.parse(localStorage.getItem('wgd-campus-defense-endless-record') || '') as EndlessRecord
    if (Number.isFinite(parsed.wave) && Number.isFinite(parsed.destroyed) && Number.isFinite(parsed.elapsed)) return parsed
  } catch {
    // 首次进入或旧格式记录无效时使用空记录。
  }
  return emptyEndlessRecord
}

function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const engineRef = useRef<BattleEngine | null>(null)
  const musicRef = useRef<HTMLAudioElement | null>(null)
  const [screen, setScreen] = useState<Screen>('title')
  const [selectedLevel, setSelectedLevel] = useState(1)
  const [unlocked, setUnlocked] = useState(() => Number(localStorage.getItem('wgd-campus-defense-unlocked') || '1'))
  const [soundOn, setSoundOn] = useState(true)
  const soundOnRef = useRef(soundOn)
  const unlockedRef = useRef(unlocked)
  const [snapshot, setSnapshot] = useState<BattleSnapshot>(emptySnapshot)
  const [result, setResult] = useState<BattleResult | null>(null)
  const [pauseOpen, setPauseOpen] = useState(false)
  const [endlessRecord, setEndlessRecord] = useState<EndlessRecord>(loadEndlessRecord)

  useEffect(() => {
    soundOnRef.current = soundOn
  }, [soundOn])

  useEffect(() => {
    unlockedRef.current = unlocked
  }, [unlocked])

  useEffect(() => {
    const music = new Audio(asset('wgd-campus-defense-bgm.mp3'))
    music.loop = true
    music.preload = 'auto'
    music.volume = 0.24
    musicRef.current = music
    return () => {
      music.pause()
      musicRef.current = null
    }
  }, [])

  const startBackgroundMusic = () => {
    const music = musicRef.current
    if (!music || !soundOnRef.current) return
    music.muted = false
    void music.play().catch(() => {
      // 首次交互前浏览器可能拒绝播放；后续按钮操作会再次尝试启动。
    })
  }

  const toggleSound = () => {
    const next = !soundOnRef.current
    soundOnRef.current = next
    setSoundOn(next)
    const music = musicRef.current
    if (!music) return
    music.muted = !next
    if (next) startBackgroundMusic()
  }

  useEffect(() => {
    if (!canvasRef.current) return
    const engine = new BattleEngine({
      canvas: canvasRef.current,
      onSnapshot: setSnapshot,
      onResult: (nextResult) => {
        setResult(nextResult)
        setPauseOpen(false)
        if (nextResult.won && nextResult.levelId < 6) {
          const next = Math.max(unlockedRef.current, nextResult.levelId + 1)
          setUnlocked(next)
          localStorage.setItem('wgd-campus-defense-unlocked', String(next))
        }
        if (nextResult.levelId === 6) {
          setEndlessRecord((previous) => {
            const next = mergeEndlessRecord(previous, nextResult)
            localStorage.setItem('wgd-campus-defense-endless-record', JSON.stringify(next))
            return next
          })
        }
        setScreen('result')
      },
      onSound: (kind) => { if (soundOnRef.current) playTone(kind) },
    })
    engineRef.current = engine
    return () => engine.dispose()
  }, [])

  const level = getLevel(selectedLevel)
  const isEndlessUnlocked = unlocked >= 6
  const weaponUnlocked = selectedLevel >= 4 ? 3 : selectedLevel >= 3 ? 2 : 1
  const missionGrade = result ? scoreMission(result, getLevel(result.levelId).enemyPlan.length) : null

  const chooseLevel = (id: number) => {
    if (id === 6 && !isEndlessUnlocked) return
    if (id > unlocked && id !== 6) return
    setSelectedLevel(id)
    if (soundOn) playTone('select')
  }

  const openBriefing = () => {
    setResult(null)
    setScreen('briefing')
  }

  const beginBattle = () => {
    const weaponCount = selectedLevel === 6 ? 3 : weaponUnlocked
    engineRef.current?.loadLevel(selectedLevel, weaponCount)
    engineRef.current?.start()
    setPauseOpen(false)
    startBackgroundMusic()
    setScreen('battle')
  }

  const quitToSelect = () => {
    engineRef.current?.togglePause()
    setPauseOpen(false)
    setScreen('select')
  }

  const useWeapon = (weapon: Weapon) => engineRef.current?.setWeapon(weapon)
  const pauseBattle = () => {
    engineRef.current?.togglePause()
    setPauseOpen(true)
  }
  const resumeBattle = () => {
    engineRef.current?.togglePause()
    setPauseOpen(false)
  }

  return (
    <main className={`game-shell screen-${screen}`}>
      <canvas ref={canvasRef} className="battle-canvas" aria-label="WGD 校园防线坦克大战战场" />

      <header className="topbar">
        <span className="system-mark">WGD-01 / CAMPUS DEFENSE</span>
        <div className="top-actions">
          <button className="icon-button" onClick={toggleSound} aria-label={soundOn ? '关闭声音' : '开启声音'}>{soundOn ? '🔊' : '🔇'}</button>
          <button className="icon-button" onClick={() => setScreen('title')} aria-label="返回开场页">←</button>
        </div>
      </header>

      {screen === 'title' && (
        <section className="title-screen" style={{ backgroundImage: `linear-gradient(90deg, rgba(4,32,28,.88) 0%, rgba(4,32,28,.62) 38%, rgba(4,32,28,.15) 72%), url(${asset('campus-battle-concept.jpg')})` }}>
          <article className="archive-panel title-panel">
            <p className="eyebrow">WGD-01 / CAMPUS DEFENSE SYSTEM</p>
            <h1>WGD 校园防线</h1>
            <p className="subtitle">坦克大战 · CAMPUS DEFENSE</p>
            <p className="title-copy">校园智能演训系统发生异常。操控唯一保留人工授权的 WGD-01，穿过失控防线，回收被篡改的区域权限。</p>
            <section className="intro-guide" aria-label="新手操作教程">
              <p className="guide-heading">新手操作 / FIELD MANUAL</p>
              <div className="guide-grid">
                <div className="guide-item"><kbd>W A S D</kbd><span>移动坦克</span></div>
                <div className="guide-item"><kbd>鼠标移动</kbd><span>调整炮管方向</span></div>
                <div className="guide-item"><kbd>左键 / 空格</kbd><span>发射炮弹</span></div>
                <div className="guide-item"><kbd>1 / 2 / 3</kbd><span>切换已授权武器</span></div>
              </div>
            </section>
            <button className="primary-button" onClick={() => { startBackgroundMusic(); setScreen('select') }}>启动战役 <span>›</span></button>
            <div className="title-meta"><span>王果典 · 原创校园战役地图</span><span>WASD / 空格 / 1-2-3</span></div>
          </article>
        </section>
      )}

      {screen === 'select' && (
        <section className="select-screen">
          <aside className="mission-list archive-panel">
            <p className="eyebrow">CAMPAIGN INDEX / 区域权限回收</p>
            <h2>战役目录</h2>
            {levels.slice(0, 5).map((item) => {
              const locked = item.id > unlocked
              return <button key={item.id} disabled={locked} className={`mission-row ${selectedLevel === item.id ? 'active' : ''} ${locked ? 'locked' : ''}`} onClick={() => chooseLevel(item.id)}>
                <strong>{String(item.id).padStart(2, '0')}</strong><span><b>{item.title}</b><small>{locked ? '权限待恢复' : item.subtitle}</small></span><em>{locked ? 'LOCKED' : item.id < unlocked ? '✓' : 'READY'}</em>
              </button>
            })}
            <button disabled={!isEndlessUnlocked} className={`night-row ${selectedLevel === 6 ? 'active' : ''}`} onClick={() => chooseLevel(6)}>
              <span>夜间警报 / 无尽挑战</span><b>{isEndlessUnlocked ? `ONLINE · 最高 ${endlessRecord.wave} 波` : '通关主线后解锁'}</b>
            </button>
          </aside>
          <article className="mission-preview" style={{ backgroundImage: `linear-gradient(90deg, rgba(7,45,38,.88) 0%, rgba(7,45,38,.3) 55%, rgba(7,45,38,.02)), url(${asset(level.mapImage)})` }}>
            <div className="mission-preview-copy">
              <p className="eyebrow">{level.code} · {level.difficulty}</p>
              <h2>{level.title}</h2>
              <p className="mission-subtitle">{level.subtitle}</p>
              <p>{level.objective}</p>
              <div className="mission-tags"><span>敌军 {level.enemyPlan.length}+</span><span>单坦克突围</span><span>{level.unlocks === 3 ? '全武器授权' : `授权等级 ${level.unlocks}`}</span></div>
              {level.reward && <p className="reward">{level.reward}</p>}
              <button className="primary-button" onClick={openBriefing}>查看任务简报 <span>›</span></button>
            </div>
          </article>
        </section>
      )}

      {screen === 'briefing' && (
        <section className="overlay-center">
          <article className="archive-panel briefing-card">
            <p className="eyebrow">{level.code} / 授权确认</p>
            <h2>{level.title}</h2>
            <p className="briefing-copy">{level.briefing}</p>
            <div className="briefing-grid"><span>任务目标</span><b>{level.objective}</b><span>敌军编制</span><b>{level.enemyPlan.length} 个起始单位</b><span>授权装备</span><b>{weaponUnlocked === 1 ? '训练主炮' : weaponUnlocked === 2 ? '训练主炮 / 爆破榴弹' : '训练主炮 / 爆破榴弹 / 战术脉冲'}</b></div>
            <div className="button-row"><button className="secondary-button" onClick={() => setScreen('select')}>返回目录</button><button className="primary-button" onClick={beginBattle}>开始部署 <span>›</span></button></div>
          </article>
        </section>
      )}

      {screen === 'battle' && <BattleHud snapshot={snapshot} onWeapon={useWeapon} onPause={pauseBattle} onQuit={quitToSelect} />}
      {screen === 'battle' && pauseOpen && <PausePanel levelTitle={level.title} objective={level.objective} endlessRecord={endlessRecord} onResume={resumeBattle} onQuit={quitToSelect} />}

      {screen === 'result' && result && (
        <section className="overlay-center">
          <article className={`archive-panel result-card ${result.won ? 'success' : 'failure'}`}>
            <p className="eyebrow">{result.won ? '区域权限恢复' : '防线状态异常'}</p>
            <h2>{result.won ? '任务完成' : '任务失败'}</h2>
            <p>{result.reason}</p>
            {missionGrade && <section className={`mission-grade grade-${missionGrade.letter.toLowerCase()}`} aria-label={`任务评级 ${missionGrade.letter}`}><span>MISSION GRADE</span><strong>{missionGrade.letter}</strong><div><b>{missionGrade.score} / 100</b><p>{missionGrade.note}</p></div></section>}
            <div className="result-stats"><span>击毁单位 <b>{result.destroyed}</b></span><span>任务状态 <b>{result.won ? '完成' : '中断'}</b></span><span>{result.levelId === 6 ? '坚持波次' : '战役耗时'} <b>{result.levelId === 6 ? `${result.wave} 波` : `${Math.round(result.elapsed)} 秒`}</b></span></div>
            {result.levelId === 6 && <section className="endless-record"><span>夜间档案 / BEST RECORD</span><b>最高 {endlessRecord.wave} 波 · {endlessRecord.destroyed} 击毁 · {Math.round(endlessRecord.elapsed)} 秒</b></section>}
            <p className="after-action">{result.won ? getLevel(result.levelId).afterAction : '系统将重新载入本区域的安全协议。'}</p>
            <div className="button-row"><button className="secondary-button" onClick={() => setScreen('select')}>返回目录</button><button className="primary-button" onClick={() => { engineRef.current?.restart(); setScreen('battle') }}>再次部署 <span>›</span></button></div>
          </article>
        </section>
      )}
    </main>
  )
}

function BattleHud({ snapshot, onWeapon, onPause, onQuit }: { snapshot: BattleSnapshot; onWeapon: (weapon: Weapon) => void; onPause: () => void; onQuit: () => void }) {
  const weaponCards: { key: Weapon; index: number; name: string; note: string }[] = [
    { key: 'cannon', index: 1, name: '训练主炮', note: '标准直射' },
    { key: 'grenade', index: 2, name: '爆破榴弹', note: '可破砖墙' },
    { key: 'pulse', index: 3, name: '战术脉冲', note: '范围停滞' },
  ]
  return <>
    <section className="mission-hud"><p>{snapshot.message || '区域权限回收中'}</p><span>第 {snapshot.wave} 波 · 剩余敌军 <b>{String(snapshot.enemies).padStart(2, '0')}</b></span><div className="wave-progress"><small>本波接入 {snapshot.waveDeployed} / {snapshot.waveTotal || '?'}</small><i><b style={{ width: `${Math.min(100, (snapshot.waveDeployed / Math.max(1, snapshot.waveTotal)) * 100)}%` }} /></i></div></section>
    <section className="battle-actions"><button className="small-control" onClick={onPause}>暂停</button><button className="small-control" onClick={onQuit}>退出</button></section>
    <section className="player-hud"><p>WGD-01 / 玩家状态</p><div className="health-pips">{Array.from({ length: snapshot.playerMaxHp }, (_, index) => <i key={index} className={index < snapshot.playerHp ? 'on' : ''} />)}</div></section>
    <section className="weapon-hud">{weaponCards.map((item) => {
      const isUnlocked = item.index <= snapshot.unlockedWeapons
      return <button key={item.key} disabled={!isUnlocked} className={`${snapshot.weapon === item.key ? 'active' : ''} weapon-${item.key} ${!isUnlocked ? 'locked' : ''}`} onClick={() => onWeapon(item.key)}><small>{item.index} / WEAPON</small><b>{isUnlocked ? item.name : 'LOCKED'}</b><em>{isUnlocked ? item.note : '等待授权'}</em></button>
    })}</section>
  </>
}

function PausePanel({ levelTitle, objective, endlessRecord, onResume, onQuit }: { levelTitle: string; objective: string; endlessRecord: EndlessRecord; onResume: () => void; onQuit: () => void }) {
  return <section className="pause-overlay" aria-label="暂停面板"><article className="archive-panel pause-card"><p className="eyebrow">TACTICAL PAUSE / 演训暂停</p><h2>{levelTitle}</h2><p className="pause-objective">{objective}</p><div className="pause-columns"><section><h3>操作速查</h3><p><kbd>W A S D</kbd> 移动坦克</p><p><kbd>鼠标</kbd> 调整炮管</p><p><kbd>左键 / 空格</kbd> 发射</p><p><kbd>1 / 2 / 3</kbd> 切换武器</p></section><section><h3>敌军图例</h3><div className="enemy-guide">{enemyGuide.map((item) => <div key={item.key}><i style={{ background: item.color }} /><span><b>{item.name}</b><small>{item.note}</small></span></div>)}</div></section></div><div className="pause-record"><span>夜间档案</span><b>最高 {endlessRecord.wave} 波 · {endlessRecord.destroyed} 击毁 · {Math.round(endlessRecord.elapsed)} 秒</b></div><div className="button-row"><button className="secondary-button" onClick={onQuit}>返回目录</button><button className="primary-button" onClick={onResume}>继续战斗 <span>›</span></button></div></article></section>
}

export default App
