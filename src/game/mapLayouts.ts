export type WallLayout = { x: number; y: number; w: number; h: number; steel?: boolean; label?: string }

const brick = (x: number, y: number, w: number, h: number, label?: string): WallLayout => ({ x, y, w, h, label })
const steel = (x: number, y: number, w: number, h: number): WallLayout => ({ x, y, w, h, steel: true })

/**
 * 敌军入场锚点：覆盖上方、右侧与远端侧翼。
 * BattleEngine 会按当前关卡的障碍物、可达性和彼此间距再次筛选，避免同一批单位挤在一处。
 */
export const enemySpawnAnchors = [
  { x: 1180, y: 90 }, { x: 1000, y: 90 }, { x: 820, y: 90 }, { x: 630, y: 90 }, { x: 430, y: 90 }, { x: 220, y: 105 },
  { x: 1200, y: 270 }, { x: 875, y: 250 }, { x: 700, y: 470 },
  { x: 1170, y: 620 }, { x: 1015, y: 660 }, { x: 805, y: 660 }, { x: 600, y: 685 }, { x: 365, y: 665 },
] as const

const trainingField = (): WallLayout[] => [
  brick(90, 215, 145, 24), steel(255, 275, 26, 120), brick(85, 445, 150, 24),
  brick(320, 505, 165, 26), steel(480, 355, 26, 140), brick(320, 330, 120, 26),
  brick(545, 190, 185, 26), steel(700, 210, 26, 135), brick(735, 330, 180, 26),
  steel(900, 350, 26, 130), brick(730, 515, 185, 26), steel(630, 520, 26, 120),
  brick(460, 620, 170, 26), steel(1005, 170, 26, 145), brick(990, 330, 180, 26),
  steel(1110, 360, 26, 135), brick(985, 540, 165, 26), brick(865, 590, 140, 24),
]

export const getWallLayout = (levelId: number): WallLayout[] => {
  const layout = trainingField()
  if (levelId === 2) {
    layout.push(steel(410, 405, 26, 96), brick(540, 430, 120, 24), steel(940, 455, 26, 94))
  }
  if (levelId === 3) {
    layout.push(brick(555, 270, 24, 118), brick(770, 420, 128, 24), steel(1040, 240, 26, 84))
  }
  if (levelId === 4) {
    layout.push(steel(735, 125, 32, 116), steel(780, 450, 32, 108), brick(455, 265, 126, 24))
  }
  if (levelId === 5) {
    const glyph = [
      brick(300, 250, 24, 128, 'W'), brick(340, 348, 24, 78, 'W'), brick(380, 250, 24, 128, 'W'),
      brick(510, 250, 24, 128, 'G'), brick(550, 250, 88, 24, 'G'), brick(550, 374, 88, 24, 'G'), brick(614, 310, 24, 68, 'G'),
      brick(750, 250, 24, 128, 'D'), brick(785, 250, 28, 24, 'D'), brick(810, 275, 28, 84, 'D'), brick(785, 374, 28, 24, 'D'),
    ]
    layout.push(...glyph)
  }
  return layout
}
