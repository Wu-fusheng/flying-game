# Flying

2D 飞行游戏。技术栈：Vite + TypeScript + Canvas 2D，零运行时依赖。

## 快速开始

```bash
npm install      # 安装依赖
npm run dev      # 启动开发服务器（改代码即时刷新）→ http://localhost:5173/
npm run build    # 类型检查 + 打包到 dist/
npm run preview  # 本地预览打包结果
npm run build:single  # 打包成单个 HTML（双击即玩）
```

## 为什么不能直接双击 index.html

**`file://` 不是 web 服务器，浏览器会拦截页面里的外部资源加载。**

具体表现：

- 打开**源码 `index.html`**：浏览器去加载 `src/main.ts` —— TypeScript
  浏览器根本不认识，而且 `file://` 下的 ES 模块被 CORS 拦截（origin 是 `null`）
- 打开**构建产物 `dist/index.html`**：JS 和 CSS 路径都正确，但 `file://` 下的
  `<script type="module">` 和 `<link rel=stylesheet>` 依然被 CORS 策略挡住

这是浏览器的安全策略，不是代码问题。**任何用 ES 模块构建的项目都无法靠双击 HTML 运行。**

三种正确的打开方式：

| 场景             | 做法                                                                                            |
| ---------------- | ----------------------------------------------------------------------------------------------- |
| **日常开发**     | `npm run dev` → 打开 http://localhost:5173/                                                     |
| **本地验收**     | `npm run build && npm run preview`                                                              |
| **发给别人试玩** | `npm run build:single` → 把 `dist-single/index.html` 发过去，对方双击就能玩（不需要装 Node.js） |
| **直达正式关卡** | `npm run dev` → 打开 http://localhost:5173/?mode=level1                                         |

`build:single` 用 `vite-plugin-singlefile` 把 JS 和 CSS 全部内联进 HTML，
产物只有一个约 100KB 的文件，没有任何外部请求，因此不受 `file://` 的限制。

## 关卡流程

```
启动 → 教学关卡（7 步引导） → 完成后按空格 → 正式关卡 1
```

右上角有**模式切换按钮**（教学关 / 正式关卡），可以随时直接跳到任意一关。
切换时会完整重置会话状态（敌机、靶机、弹药、生命值、教程进度全部复位），
不会出现"切到教学关还带着僚机和半箱子弹"的情况。

用 `?mode=level1` 打开可跳过教学关直接进正式关卡（调试或给别人看时用）。

## 线上发布

当前线上地址：<https://flying-shooter-88396.app.workbuddy.host/?sharecode=ZXAPTTAMLF>

**更新代码后重新发布**：

```bash
npm run build:single   # 生成 dist-single/index.html
```

然后把 `dist-single/` 目录重新部署即可（链接不变）。

**为什么发布的是 `dist-single/` 而不是项目根目录**

线上沙箱禁止从远程镜像下载 tarball（`EALLOWREMOTE`），
`npm install` 会因为装不上 `vite-plugin-singlefile` 而失败。
`dist-single/` 是纯静态产物（单个 HTML，零依赖），
部署器用 Python 静态服务器托管它，完全不需要安装依赖。

**发布产物是 `dist-single/index.html`**：所有 JS/CSS/图片都已内联，
所以它既能双击打开（file://），也能挂在任意子路径下。

## 关卡

### 线上发布

当前线上地址：<https://flying-shooter-88396.app.workbuddy.host/?sharecode=ZXAPTTAMLF>

**更新代码后重新发布**：

```bash
npm run build:single   # 生成 dist-single/index.html
```

然后把 `dist-single/` 目录重新部署即可（链接不变）。

**为什么发布的是 `dist-single/` 而不是项目根目录**

线上沙箱禁止从远程镜像下载 tarball（`EALLOWREMOTE`），
`npm install` 会因为装不上 `vite-plugin-singlefile` 而失败。
`dist-single/` 是纯静态产物（单个 HTML，零依赖），
部署器用 Python 静态服务器托管它，完全不需要安装依赖。

**发布产物是 `dist-single/index.html`**：所有 JS/CSS/图片都已内联，
所以它既能双击打开（file://），也能挂在任意子路径下。

## 关卡 1 · 遭遇（1+5 编队遭遇战）

长机 **7-ZQ** 带领 5 架僚机。击毁全部 6 架敌机即可完成任务。

- **僚机各自为战**，彼此不互相支援
- **一旦你挑战 7-ZQ**（锁定它 / 打到它 / 靠近到 900px 内），
  所有僚机立即集结支援 → 火力威胁倍增
- **两条胜利路径**：
  - 先打掉全部僚机 → 7-ZQ 独自应战（最终 Boss 战）
  - 先打掉 7-ZQ → 剩余僚机**失去攻击能力**但仍须击毁才能通关
- **7-ZQ 有导弹抗性**。实测物理上纯机动摆脱不了比例导引导弹
  （PN 天生为对抗机动设计），所以导弹对 7-ZQ 只有 15% 伤害，
  击毁它**必须用机枪**。倍率见 `config.missile.bossDamageMultiplier`
- 7-ZQ 的机动性显著高于僚机（转向 4.2 vs 2.4 rad/s，1.75 倍）

### 教学关卡

7 步引导：基础飞行 → 节流阀 → 紧急加速 → 过载体力 → 机枪 → 雷达 → 导弹。
完成后按空格进入正式关卡。

教学用的靶机只在教学关出现（绕着玩家转圈，帮你练打移动目标），
正式关卡里不会有。

## 操作

| 操作      | 按键         | 说明                               |
| --------- | ------------ | ---------------------------------- |
| 转向      | 鼠标移动     | 飞机机头朝向鼠标方向（有转向延迟） |
| 节流阀    | 鼠标距离     | 离得越远推力越大，0~100%           |
| 紧急加速  | 按住鼠标左键 | 节流阀达 110%，限时 2.5 秒 + 冷却  |
| 机枪      | 按住空格     | 连发，初始 500 发                  |
| 导弹扫描  | S            | 切换扫描模式                       |
| 导弹发射  | F            | 锁定完成后发射                     |
| 开始/重试 | 空格         | 简报界面、结算界面、教程完成       |
| 切换关卡  | 右上角按钮   | 教学关 ↔ 正式关卡                  |

## 玩法要点

- **速度有上限**。推力恒定、阻力与速度成正比，所以拉满油门加速到
  终端速度（525 px/s）后就再也快不了。阻力系数在 `engine/config.ts` 里调。
- **高速急转弯会过载**。G 值与速度成正比（a = v × ω），
  超过 3G 开始消耗体力，体力耗尽会失控坠毁。低 G 时体力自动恢复。
- **打移动目标要瞄提前量**。黄色的圈是子弹的提前量位置，不是目标当前位置。
- **导弹与机枪的分工**。导弹单发 50 伤害（僚机 100 血 → 2 发击毁），
  机枪单发 20 伤害（僚机要 5 发）。所以：
  - **导弹 = 省时间**，快速清掉僚机（但全游戏只有 4 发）
  - **机枪 = 省弹药**，打 7-ZQ 只能用机枪（它有导弹抗性）
- 敌机的机枪也会算提前量瞄准你，不会傻射。
- **敌机会规避机枪扫射**。它们能算出自己在不在你的弹道上，
  并在来得及的时候横移躲开 —— 但近距离躲不开，会改为贴身缠斗。
- **无限地图**。地形由坐标哈希确定性生成，飞到哪生成到哪。

## 目录结构

```
index.html            入口页面，内含 <canvas id="game">
src/
  main.ts             装配入口（把各系统串起来）
  core/               与游戏内容无关的基础设施
    canvas.ts         画布 + devicePixelRatio 高分屏适配
    loop.ts           渲染循环（requestAnimationFrame + dt）
    input.ts          键盘输入（读取即消费的边缘检测）
    mouse.ts          鼠标位置与按键状态
  engine/             纯逻辑层，不依赖 DOM，可单独测试
    config.ts         ★ 所有可调参数集中在这里
    vec2.ts           二维向量
    physics.ts        推力 + 阻力积分
    stamina.ts        G 值计算与体力消耗/恢复
    steering.ts       转向行为（seek/flee/pursue/evade/避碰/编队…）
  game/               游戏内容层
    game.ts           游戏主体，串联所有系统
    camera.ts         摄像机（飞机恒定屏幕中心）
    controller.ts     鼠标→操控（转向 + 节流阀 + 紧急加速）
    world.ts          无限地图（坐标哈希生成地形区块）
    draw.ts           飞机与靶机绘制
    ground.ts         地面绘制
    gun.ts / bullet.ts      机枪与子弹（含连续碰撞检测）
    aim.ts            瞄准辅助（瞄准线 / 提前量圈 / 目标框）
    target.ts         靶机（直线 / 圆周 / 八字 / 绕玩家）
    radar.ts          扫描式雷达
    lock.ts / missile.ts    锁定系统与比例导引导弹
    explosion.ts      爆炸粒子（对象池）
    state.ts          游戏状态机
    hud.ts / ui.ts    HUD 与绘制工具
    tutorial.ts / tutorialui.ts   新手教程
    steering.ts（engine/）      转向行为引擎（Reynolds 模型）
    enemy.ts / enemydraw.ts    智能敌机（AI 状态机 + 绘制）
    enemyweapons.ts   敌机武器（会算提前量的机炮 + 追踪导弹）
    health.ts         玩家生命值
    level1.ts / levelui.ts      关卡 1 编排 + 简报/结算界面
    bossui.ts         7-ZQ 头像标识 + 敌机方向指示器
styles/style.css      样式
```

`core/` 与 `engine/` 的区别：`core/` 是浏览器相关的基础设施（DOM、事件），
`engine/` 是纯计算逻辑（物理、G 值），不碰 DOM，方便单独测试。

## 调参

所有手感相关的数字都在 `src/engine/config.ts`，每个参数都有单位和说明。
常见调整项：

| 参数                     | 作用                           |
| ------------------------ | ------------------------------ |
| `plane.maxThrust`        | 最大推力加速度                 |
| `plane.dragCoefficient`  | 阻力系数，越小飞得越快但更飘   |
| `plane.turnRate`         | 转向速率，影响 G 值和操控感    |
| `gForce.threshold`       | 超过多少 G 开始消耗体力        |
| `gForce.drainPerGPerSec` | 体力消耗速度                   |
| `gun.bulletSpeed`        | 子弹速度，决定打移动目标的难度 |
| `radar.range`            | 雷达探测范围                   |

## 代码风格

Prettier（配置见 `.prettierrc`）。提交前跑 `npm run format`，
或用 `npm run format:check` 检查。`npm run build` 会先做类型检查，
类型错误不会被打包进产物。
