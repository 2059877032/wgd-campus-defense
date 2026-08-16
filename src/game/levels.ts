export type EnemyType = 'standard' | 'scout' | 'heavy' | 'laser' | 'scatter' | 'ricochet'

export type LevelConfig = {
  id: number
  code: string
  title: string
  subtitle: string
  briefing: string
  battleLine: string
  regroupLine: string
  afterAction: string
  objective: string
  reward?: string
  difficulty: string
  mapImage: string
  enemyPlan: EnemyType[]
  unlocks: number
  wgdWalls?: boolean
  night?: boolean
}

export const levels: LevelConfig[] = [
  {
    id: 1,
    code: 'MISSION 01 / 05',
    title: '绿坪训练场',
    subtitle: '异常启动',
    briefing: '07:30，晨雾还压在绿坪训练场。你的 WGD-01 终端突然收到一条没有署名的手动授权：“别让它们找到你。”下一秒，演训单位脱离待机模式，反复广播同一段被篡改的口令。你必须穿过草坪迷宫，先把异常信号的第一段坐标夺回来。',
    battleLine: '无线电杂讯中传来断续低语：“回收授权……回收授权……”',
    regroupLine: '草坪另一端的照明灯依次熄灭，新的履带声正从林荫方向逼近。',
    afterAction: '区域权限 01/05 已恢复。你在一台训练单位残骸中截获了坐标：信号正沿林荫网络分成两路。',
    objective: '清除首批失控单位，追踪异常信号的第一段坐标。',
    difficulty: '基础演训',
    mapImage: 'wgd-level-01-greenfield-training.jpg',
    enemyPlan: ['standard', 'standard', 'scout', 'standard', 'standard', 'scout'],
    unlocks: 1,
  },
  {
    id: 2,
    code: 'MISSION 02 / 05',
    title: '林荫岔路',
    subtitle: '分岔信号',
    briefing: '林荫路口的校园广播仍在播放早间音乐，但旋律被断续的机械噪声切开。两支侦察队正在把你的识别码上传到中继节点；散弹单位藏在转角，等待你踏入近距离火网。不要正面硬闯，沿树影和障碍物切断两条上传路线。',
    battleLine: '侦察单位正发送定位脉冲，信号强度持续上升。',
    regroupLine: '一条中继被切断后，另一条路线开始自动重定向。',
    afterAction: '区域权限 02/05 已恢复。最后一束定位光落向旧回廊，那里原本开放的安全门正在逐扇关闭。',
    objective: '切断两条中继路线，摆脱对 WGD-01 的持续定位。',
    difficulty: '路径判断',
    mapImage: 'wgd-level-02-tree-lined-crossroads.jpg',
    enemyPlan: ['standard', 'scout', 'scatter', 'standard', 'scout', 'standard', 'heavy', 'scatter'],
    unlocks: 1,
  },
  {
    id: 3,
    code: 'MISSION 03 / 05',
    title: '回廊封锁线',
    subtitle: '封锁协议',
    briefing: '回廊里没有风，只有安全门合拢时沉重的金属回响。墙后的控制节点仍在发出求救信号，却被激光单位隔着砖墙反复扫描。终端提示你：旧授权库中还有一枚爆破榴弹的临时许可。打穿封锁，赶在节点彻底失联前把它接回。',
    battleLine: '控制节点正在倒计时，激光扫描已覆盖回廊入口。',
    regroupLine: '砖墙后传来新的机械脚步，封锁协议正在尝试重启。',
    afterAction: '爆破榴弹授权已接入。节点临断线前传回一段影像：湖畔备用能源正在为异常核心持续供能。',
    objective: '打通封锁缺口，夺回即将失联的控制节点。',
    reward: '解锁：爆破榴弹',
    difficulty: '破障推进',
    mapImage: 'wgd-level-03-arcade-blockade.jpg',
    enemyPlan: ['standard', 'laser', 'scout', 'standard', 'scatter', 'heavy', 'laser', 'standard', 'heavy'],
    unlocks: 2,
  },
  {
    id: 4,
    code: 'MISSION 04 / 05',
    title: '湖畔警戒区',
    subtitle: '脉冲回声',
    briefing: '湖面映着红色警戒灯，备用能源站已经把整片水岸染成不稳定的光。重装单位守在桥口，弹射炮弹会借墙体转向，逼你离开掩体。你不必守住任何建筑——只要活着穿过桥口，关闭能源回路，让异常核心失去最后一层供给。',
    battleLine: '能源站过载警报响起，水面反射出不规则的紫色弹道。',
    regroupLine: '一组能源阀门关闭后，剩余防卫单位开始向桥口收缩。',
    afterAction: '战术脉冲弹已接入。湖畔灯光熄灭的瞬间，最后一段坐标指向校园中央的原始指挥区。',
    objective: '突破桥口封锁，关闭湖畔能源回路。',
    reward: '解锁：战术脉冲弹',
    difficulty: '桥口防守',
    mapImage: 'wgd-level-04-lakeside-alert.jpg',
    enemyPlan: ['standard', 'heavy', 'ricochet', 'scatter', 'standard', 'laser', 'heavy', 'ricochet', 'scout', 'heavy'],
    unlocks: 3,
  },
  {
    id: 5,
    code: 'MISSION 05 / 05',
    title: 'WGD 核心防区',
    subtitle: '原始授权',
    briefing: '原始指挥区的砖墙保留着 WGD 的最初布局，像一张只有你能读懂的地图。异常核心已把激光、散弹与弹射单位全部唤醒，它们不再试图占领地点，只想夺走你手中的最后授权。穿过这片旧防区，回收密钥，并亲手结束那段被篡改的命令。',
    battleLine: '异常核心正在模拟你的移动轨迹，所有单位开始收紧包围。',
    regroupLine: '核心信号短暂失稳，下一批单位改从不同侧翼压入。',
    afterAction: '校园防线恢复运行。异常核心在终端上留下最后一行文字：“授权归还给行进者。”WGD-01，任务完成；夜间警报终端已向你开放。',
    objective: '穿越 WGD 原始布局，回收最后密钥并终止异常命令。',
    difficulty: '核心防守',
    mapImage: 'wgd-level-05-wgd-core.jpg',
    enemyPlan: ['heavy', 'laser', 'scatter', 'heavy', 'ricochet', 'scout', 'heavy', 'laser', 'heavy', 'scatter', 'ricochet', 'standard', 'heavy'],
    unlocks: 3,
    wgdWalls: true,
  },
  {
    id: 6,
    code: 'NIGHT ALERT / ENDLESS',
    title: '夜间警报',
    subtitle: '无尽防守',
    briefing: '主线结束后的夜晚，校园重新安静下来。但终端偶尔仍会亮起一条未知信号：它不是命令，更像有人在测试你是否还会前进。没有基地需要守，也没有终点可等——尽可能久地穿行、闪避、反击，看看黑夜会送来多少波残余单位。',
    battleLine: '夜间信号重新上线，远处灯光正被逐盏点亮。',
    regroupLine: '短暂的静默后，新的残余单位从黑暗中获得了坐标。',
    afterAction: '夜间突围记录已归档。',
    objective: '在无尽夜间警报中持续突围，突破自己的波次记录。',
    difficulty: '无尽挑战',
    mapImage: 'campus-battle-concept.jpg',
    enemyPlan: ['standard', 'scout', 'heavy', 'laser', 'scatter', 'ricochet'],
    unlocks: 3,
    night: true,
  },
]

export const getLevel = (id: number) => levels.find((level) => level.id === id) ?? levels[0]
