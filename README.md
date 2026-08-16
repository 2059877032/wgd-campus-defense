# WGD 校园防线：坦克大战

王果典原创的浏览器坦克战术小游戏。项目以 **React + TypeScript + Vite + Canvas 2D** 构建，可直接部署到 GitHub Pages。

## 作业要求对应

| 要求 | 项目实现 |
| --- | --- |
| 玩家操作与发射炮弹 | 使用 `WASD` 控制移动，鼠标瞄准，按住鼠标左键或空格发射。 |
| 敌军、障碍物与碰撞 | 六类敌军、砖墙与钢制路障；实现单位、炮弹、墙体与边界碰撞。 |
| 胜负判定 | 玩家被击毁时任务失败；消灭本关全部波次敌军时任务完成。 |
| 三张以上校园地图 | 含五个独立校园战役地图与一个夜间无尽挑战地图。 |
| 身份标识 | 第五关采用 `WGD` 砖墙布局；战场底层另有“浪尖”水印。 |
| 交互与反馈 | 多武器系统、特殊敌军、巡逻/战术 AI、爆炸特效、音效和可静音背景音乐。 |
| 响应式设计 | 针对窄屏设备提供单列选关和压缩 HUD 布局。 |

## 本地运行

需要 Node.js 22+ 与 pnpm 10+。

```bash
pnpm install
pnpm dev
```

## 发布前检查

```bash
pnpm verify:maps
pnpm check
pnpm build
pnpm lint
```

## GitHub Pages 部署

1. 在 GitHub Desktop 中创建或发布名为 **`wgd-campus-defense`** 的公开仓库。
2. 将本项目文件完整提交并推送到 `main` 分支。不要提交 `node_modules` 或 `dist`，它们已在 `.gitignore` 中排除。
3. 在仓库网页中进入 **Settings → Pages**，将发布来源选为 **GitHub Actions**。
4. 等待仓库内的 `Deploy to GitHub Pages` 工作流完成。工作流会自动打包并发布 `dist` 目录。
5. 正式地址为：`https://2059877032.github.io/wgd-campus-defense/`。

> 仓库名必须保持为 `wgd-campus-defense`，因为 Vite 已为这个 GitHub Pages 路径配置资源基路径。

## 操作说明

| 操作 | 键位 |
| --- | --- |
| 移动 | `W` `A` `S` `D` |
| 瞄准 | 鼠标移动 |
| 开火 | 鼠标左键或空格 |
| 切换武器 | `1` `2` `3` |
| 静音 | 右上角声音按钮 |

## 项目结构

```text
src/game/BattleEngine.ts  Canvas 战斗引擎、AI、碰撞与特效
src/game/levels.ts        六个关卡的地图、剧情与敌军编制
src/game/mapLayouts.ts    障碍物布局与连通性验证数据
src/App.tsx               开场、选关、简报、HUD 与结算流程
public/assets/            战役地图与背景音乐
.github/workflows/        GitHub Pages 自动部署工作流
```
