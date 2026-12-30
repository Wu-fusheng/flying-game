import { setupCanvas } from '../core/canvas';
import { Input } from '../core/input';
import { Mouse } from '../core/mouse';
import { GameLoop } from '../core/loop';
import { CONFIG } from '../engine/config';
import { Vec2 } from '../engine/vec2';
import { integratePlane } from '../engine/physics';
import {
  computeGForce,
  createStamina,
  updateStamina,
  type GForceInfo,
} from '../engine/stamina';
import { Camera } from './camera';
import { PlaneController } from './controller';
import { drawPlane, drawTarget } from './draw';
import { computeAimAssist, drawAimAssist, drawBullets } from './aim';
import { segmentHitsCircle } from './bullet';
import { computeMuzzlePosition, Gun } from './gun';
import { createTarget, updateTarget, type Target } from './target';
import { ExplosionPool } from './explosion';
import { Tutorial } from './tutorial';
import { drawTutorial } from './tutorialui';
import {
  applyEnemySteering,
  BOSS_KIND,
  createEnemy,
  integrateEnemy,
  updateEnemyAI,
  WINGMAN_KIND,
  type EnemyAircraft,
  type EnemyAIContext,
} from './enemy';
import { drawEnemy, drawEnemyMuzzleFlash } from './enemydraw';
import {
  drawEnemyBullets,
  drawEnemyMissiles,
  drawPlayerDamageFeedback,
  drawPlayerHealth,
  isPlayerFlashing,
} from './enemybulletdraw';
import { EnemyWeapons } from './enemyweapons';
import {
  createHealth,
  damagePlayer,
  updateHealth,
  PLAYER_HIT_RADIUS,
} from './health';
import { Radar } from './radar';
import { LockSystem } from './lock';
import { MissileSystem, drawMissiles } from './missile';
import {
  drawLockProgressBar,
  drawLockReticle,
  drawMissileCooldown,
  drawScanModeCursor,
} from './lockui';
import { drawGround } from './ground';
import { drawHud } from './hud';
import { drawVignette } from './ui';
import {
  applyStall,
  createCrashState,
  updateCrash,
  type CrashState,
  type GamePhase,
} from './state';
import { World } from './world';
import {
  createLevelState,
  getLevelProgress,
  spawnLevel1Enemies,
  updateLevel,
  shouldRally,
  LEVEL_1,
} from './level1';
import { drawBriefing, drawLevelProgress } from './levelui';
import { BossIndicator, drawEnemyDirectionIndicators } from './bossui';

/**
 * 瞄准辅助参数。
 * AIM_CONE_ANGLE：准星在多大角度内算"瞄准了目标"。
 *   取 0.12 rad（约 7°），太宽会误锁目标，太窄会很难对准。
 * AIM_RANGE：瞄准辅助的有效距离（像素）。
 */
const AIM_CONE_ANGLE = 0.21; // 约 12°
const AIM_RANGE = 1600;

/**
 * 游戏主体：把所有系统串起来。
 *
 * 单独抽成类，是因为 main.ts 里如果既装配又跑逻辑，
 * 到了后期（武器、雷达、导弹、教程）会变成一团乱麻。
 */
export class Game {
  phase: GamePhase = 'flying';

  readonly plane = {
    position: new Vec2(0, 0),
    speed: 0,
    heading: 0,
    throttle: 0,
  };

  readonly camera = new Camera();
  readonly world = new World();
  readonly controller: PlaneController;
  readonly stamina = createStamina();
  readonly crash: CrashState = createCrashState(this.plane.position);

  /** 机枪 */
  readonly gun = new Gun();
  /** 靶机列表 */
  readonly targets: Target[] = [];
  /** 爆炸粒子池 */
  readonly explosions = new ExplosionPool();
  /** 雷达 */
  readonly radar = new Radar();
  /** 新手教程 */
  readonly tutorial = new Tutorial();
  /** 敌机（智能战机）列表 */
  readonly enemies: EnemyAircraft[] = [];
  /** 敌机武器（机炮 + 导弹） */
  readonly enemyWeapons = new EnemyWeapons();
  /** 玩家生命值 */
  readonly health = createHealth();

  /**
   * 游戏模式。
   *
   * tutorial = 教学关卡（靶机不攻击，7 步引导）
   * level1   = 正式关卡 1（1+5 编队遭遇战）
   *
   * 通过 URL 参数 ?mode=tutorial 切换，方便测试与回归。
   */
  mode: 'tutorial' | 'level1';

  // ── 关卡 1 ──
  /** 关卡状态 */
  readonly level = createLevelState();
  /** 本帧 7-ZQ 是否被玩家命中（用于触发僚机集结） */
  private bossDamagedThisFrame = false;
  /** 累计击毁的敌机数 */
  enemiesKilled = 0;
  /** 7-ZQ 的 Boss 标识（头像 + 血条） */
  readonly bossIndicator = new BossIndicator();
  /** 敌机 AI 上下文（复用避免每帧分配） */
  private readonly enemyCtx: EnemyAIContext = {
    playerPosition: new Vec2(),
    playerVelocity: new Vec2(),
    playerHeading: 0,
    playerFiring: false,
    allies: [],
    incomingMissiles: [],
    rallyMode: false,
    rng: () =>
      (this.rngState = (this.rngState * 1664525 + 1013904223) >>> 0) /
      4294967296,
  };
  /** 上一帧飞机位置（用于计算飞行距离） */
  private lastPlanePosition = new Vec2();
  /** 上一帧是否处于紧急加速（用于统计次数） */
  private wasBoosting = false;
  /** 上一帧在飞的导弹数（用于统计发射次数） */
  private lastMissileCount = 0;
  /** 雷达是否已扫到过目标 */
  private radarHasDetected = false;
  /** 教程完成时的收尾处理是否已执行（只执行一次） */
  private tutorialCompletedHandled = false;
  /** 是否要求僚机向玩家集结（7-ZQ 参战时为 true） */
  rallyMode = false;
  /** 导弹系统 */
  readonly missileSystem = new MissileSystem();
  /** 锁定系统 */
  readonly lock = new LockSystem();
  /** 导弹装填冷却剩余时间 */
  missileCooldown = 0;
  /** 瞄准辅助的临时结果（复用对象避免每帧分配） */
  private readonly aimResult = { target: null, leadPoint: null };
  /** 枪口位置缓存 */
  private readonly muzzlePos = new Vec2();
  /** 准星的世界坐标缓存 */
  private readonly reticleWorld = new Vec2();

  /** 上一帧的过载信息，UI 要用 */
  gForce: GForceInfo = { g: 0, overThreshold: false, excess: 0 };

  /** 紧急加速状态 */
  boosting = false;

  /** 随机数发生器（坠毁动画用） */
  private rngState = 12345;

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly width: number,
    private readonly height: number,
    private readonly mouse: Mouse,
    private readonly input: Input,
    mode: 'tutorial' | 'level1' = 'level1',
  ) {
    this.mode = mode;
    this.controller = new PlaneController(this.plane);
    this.camera.setViewport(width, height);

    if (this.mode === 'tutorial') {
      // 教程用的靶机：三种运动模式，方便玩家观察提前量与追踪效果
      this.targets.push(
        // 圆周航线
        createTarget(new Vec2(600, -300), 'orbit', new Vec2(600, -300)),
        // 八字航线
        createTarget(new Vec2(-500, 250), 'figure8', new Vec2(-500, 250)),
        // 直线巡逻
        createTarget(new Vec2(300, 500), 'patrol'),
      );
    } else {
      // 正式关卡：敌机编队在简报确认后出场
      this.level.phase = 'briefing';
    }
  }

  /** 简单的伪随机（避免每帧 Math.random 造成不可复现） */
  private rng(): number {
    this.rngState = (this.rngState * 1664525 + 1013904223) >>> 0;
    return this.rngState / 4294967296;
  }

  /**
   * 开始关卡 1：敌机编队出场。
   */
  private startLevel1(): void {
    this.enemies.length = 0;
    this.enemyWeapons.clear();
    this.enemies.push(
      ...spawnLevel1Enemies(this.plane.position, () => this.rng()),
    );
    this.level.phase = 'deploying';
    this.level.deployProgress = 0;
    this.level.bossEngaged = false;
    this.level.rallyMode = false;
    this.level.bossDown = false;
    this.level.wingmenDown = 0;
    this.level.resultTimer = 0;
    this.enemiesKilled = 0;
  }

  /**
   * 重开关卡 1：完全复位所有状态。
   */
  private restartLevel1(): void {
    this.resetSession();
    this.startLevel1();
    this.level.phase = 'briefing';
    this.level.resultTimer = 0;
  }

  /**
   * 复位一次游戏会话的所有状态。
   *
   * 【为什么需要统一复位】
   * 模式切换（教学关 ↔ 正式关）时，如果不把所有状态清干净，
   * 会出现"从正式关切到教学关，还带着 3 架僚机和半箱子弹"这种脏状态。
   * 教学与正式关的敌机、靶机、弹药、进度完全不同，必须整体重置。
   */
  private resetSession(): void {
    // 玩家
    this.plane.position.set(0, 0);
    this.plane.speed = 0;
    this.plane.heading = 0;
    this.plane.throttle = 0;
    this.phase = 'flying';
    this.stamina.value = 1;
    this.stamina.exhausted = false;
    this.gForce = { g: 0, overThreshold: false, excess: 0 };
    this.crash.elapsed = 0;
    this.crash.finished = false;
    this.controller.reset();

    // 生命值
    this.health.hp = this.health.maxHp;
    this.health.dead = false;
    this.health.invincibility = 0;
    this.health.damageFlash = 0;

    // 武器
    this.gun.ammo = CONFIG.gun.initialAmmo;
    this.gun.bullets.clear();
    this.missileSystem.ammo = CONFIG.missile.initialAmmo;
    this.missileSystem.clear();
    this.enemyWeapons.clear();

    // 战场
    this.enemies.length = 0;
    this.targets.length = 0;
    this.explosions.clear();
    this.enemiesKilled = 0;
    this.bossDamagedThisFrame = false;

    // 锁定与扫描
    this.lock.scanning = false;
    this.lock.target = null;
    this.lock.progress = 0;
    this.lock.locked = false;

    // 追踪辅助
    this.lastPlanePosition.set(0, 0);
    this.lastMissileCount = 0;
    this.wasBoosting = false;
  }

  /**
   * 切换游戏模式（教学关 ↔ 正式关卡）。
   *
   * @param mode 目标模式
   */
  switchMode(mode: 'tutorial' | 'level1'): void {
    if (this.mode === mode) return;

    this.mode = mode;
    this.resetSession();

    if (mode === 'tutorial') {
      // 教学关：重新生成三个教学靶机，教程从第 1 步开始
      this.targets.push(
        createTarget(new Vec2(600, -300), 'orbit', new Vec2(600, -300)),
        createTarget(new Vec2(-500, 250), 'figure8', new Vec2(-500, 250)),
        createTarget(new Vec2(300, 500), 'patrol'),
      );
      this.tutorial.reset();
    } else {
      // 正式关卡：进简报界面
      this.level.phase = 'briefing';
      this.level.resultTimer = 0;
    }
  }

  update(dt: number): void {
    // ═══════════════════════════════════════════════
    // 教学关：完成后按空格进入正式关卡
    // ═══════════════════════════════════════════════
    if (this.mode === 'tutorial' && this.tutorial.completed) {
      this.tutorial.resultTimer += dt;
      // 留 1 秒让"教程完成"的提示闪完，再接受输入
      if (this.tutorial.resultTimer > 1 && this.input.isJustPressed(' ')) {
        this.switchMode('level1');
        return;
      }
      this.camera.follow(this.plane.position);
      return;
    }

    // ═══════════════════════════════════════════════
    // 正式关卡：简报 / 出场 / 结算 阶段不走战斗逻辑
    // ═══════════════════════════════════════════════
    if (this.mode === 'level1') {
      if (this.level.phase === 'briefing') {
        // 简报界面：按空格开始
        this.level.resultTimer += dt;
        if (this.input.isJustPressed(' ')) {
          this.startLevel1();
        }
        this.camera.follow(this.plane.position);
        return;
      }

      if (this.level.phase === 'victory' || this.level.phase === 'defeat') {
        this.level.resultTimer += dt;
        // 结算界面：按空格重试
        if (this.level.resultTimer > 1 && this.input.isJustPressed(' ')) {
          this.restartLevel1();
        }
        updateCrash(this.crash, dt, this.plane, () => this.rng());
        this.camera.follow(this.plane.position);
        return;
      }
    }

    // ── 失控状态：不再接受操控，播放坠毁动画 ──
    if (this.phase === 'stalling' || this.phase === 'crashed') {
      updateCrash(this.crash, dt, this.plane, () => this.rng());
      if (this.crash.finished) this.phase = 'crashed';
      this.camera.follow(this.plane.position);
      return;
    }

    // ── 操控 ──
    const control = this.controller.update(this.mouse, this.camera, dt);
    this.boosting = control.boosting;

    // ── 物理积分 ──
    // 失速：速度过低时推力效率下降
    const effectiveThrottle = applyStall(this.plane.throttle, this.plane.speed);
    const savedThrottle = this.plane.throttle;
    this.plane.throttle = effectiveThrottle;
    integratePlane(this.plane, dt);
    this.plane.throttle = savedThrottle; // 存回原始节流阀（UI 显示用）

    // ── 过载与体力 ──
    this.gForce = computeGForce(
      this.plane.speed,
      control.turnRate,
      effectiveThrottle,
    );
    updateStamina(this.stamina, dt, this.gForce);

    // 教程期间：体力不会真正耗尽，避免玩家在学过载的步骤里坠毁卡关。
    // 体力到下限后会自动缓慢回升，给玩家喘息的机会。
    if (!this.tutorial.completed) {
      const floor = CONFIG.gForce.tutorialStaminaFloor;
      if (this.stamina.value < floor) {
        this.stamina.value = Math.min(
          floor,
          this.stamina.value + CONFIG.gForce.recoverPerSec * dt,
        );
        this.stamina.exhausted = false;
      }
    }

    // 体力耗尽 → 失控
    if (this.stamina.exhausted) {
      this.phase = 'stalling';
      this.crash.debrisPosition = this.plane.position.clone();
    }

    // 准星的世界坐标（瞄准辅助要用）
    this.camera.toWorld(
      this.mouse.position.x,
      this.mouse.position.y,
      this.reticleWorld,
    );

    // ── 导弹锁定系统 ──
    // S 键切换扫描模式（边缘检测：轻按也能触发）
    if (this.input.isJustPressed('s')) {
      this.lock.toggleScanning();
    }

    // 给锁定系统提供瞄准信息。
    // 用**准星方向**（鼠标指向）而不是机头朝向 —— 两者在玩家瞄准时
    // 可能不一致（机头有转向延迟），统一用准星才符合直觉。
    this.lock.origin = this.plane.position;
    this.lock.aimDirection = Math.atan2(
      this.reticleWorld.y - this.plane.position.y,
      this.reticleWorld.x - this.plane.position.x,
    );
    // 锁定目标来源：正式关卡锁敌机，教程锁靶机
    this.lock.update(dt, this.mode === 'level1' ? this.enemies : this.targets);

    // ── 导弹发射 ──
    // F 键：已锁定且有弹时发射。
    // 用 isJustPressed（读取即消费）而不是 isDown ——
    // 玩家是"点一下"F，不是"按住"F，用 isDown 会要求按键一直按着。
    if (
      this.input.isJustPressed('f') &&
      this.lock.locked &&
      this.missileCooldown <= 0
    ) {
      this.fireMissile();
    }
    if (this.missileCooldown > 0) {
      this.missileCooldown = Math.max(0, this.missileCooldown - dt);
    }

    // ── 导弹飞行 ──
    this.missileSystem.update(dt);

    // 导弹命中检测：导弹命中时会把靶机标记为 destroyed，
    // 这里扫描靶机状态，把新击毁的算作导弹击杀（通知教程）。
    for (const t of this.targets) {
      if (t.destroyed && t.hp <= 0 && !t.countedAsMissileKill) {
        t.countedAsMissileKill = true;
        this.tutorial.onKill(true);
        this.explosions.explode(t.position, 26, () => this.rng());
      }
    }

    // ── 雷达扫描 ──
    this.radar.update(dt);
    // 雷达扫到过目标（用于教程的雷达步骤）
    if (!this.radarHasDetected) {
      for (const t of this.targets) {
        const dx = t.position.x - this.plane.position.x;
        const dy = t.position.y - this.plane.position.y;
        if (Math.hypot(dx, dy) <= CONFIG.radar.range) {
          this.radarHasDetected = true;
          break;
        }
      }
    }

    // ── 敌机 AI 与物理 ──
    this.updateEnemies(dt);

    // ── 关卡 1 状态推进 ──
    if (this.mode === 'level1') {
      // 玩家是否正在锁定 7-ZQ（挑战它的另一个信号）
      const bossLocked =
        this.lock.scanning &&
        this.lock.target !== null &&
        this.lock.target.isBoss === true;

      updateLevel(
        this.level,
        this.enemies,
        this.plane.position,
        this.bossDamagedThisFrame,
        bossLocked,
        dt,
      );

      // 7-ZQ 被击毁 → 僚机失去攻击能力
      if (this.level.bossDown) {
        for (const e of this.enemies) {
          if (!e.isBoss) e.disarmed = true;
        }
      }

      // 玩家阵亡 → 任务失败
      if (this.health.dead && this.level.phase === 'engaged') {
        this.level.phase = 'defeat';
        this.level.resultTimer = 0;
      }
    }
    this.bossDamagedThisFrame = false;

    // ── 靶机运动 ──
    for (const t of this.targets) {
      // 绕圈模式的靶机中心跟随玩家，保证始终在视野内
      if (t.variant === 'escort') {
        t.escortCenter.set(this.plane.position.x, this.plane.position.y);
      }
      updateTarget(t, dt);
    }

    // ── 爆炸粒子 ──
    this.explosions.update(dt);

    // ── 清理已消散的靶机 ──
    // 击毁后播放消散动画，播完就移除，避免靶机无限累积
    for (let i = this.targets.length - 1; i >= 0; i--) {
      const t = this.targets[i];
      if (t.destroyed && t.fade >= 1) {
        this.targets.splice(i, 1);
      }
    }

    // ── 机枪开火（按住空格）──
    const muzzle = computeMuzzlePosition(
      this.plane.position,
      this.plane.heading,
      CONFIG.plane.size * 0.8,
      this.muzzlePos,
    );
    this.gun.update(dt, this.input.isDown(' '), muzzle, this.plane.heading);
    this.gun.updateBullets(
      dt,
      CONFIG.bullet.boundRadius,
      this.camera.position.x,
      this.camera.position.y,
    );

    // ── 子弹命中检测 ──
    this.checkBulletHits();

    // ── 摄像机跟随 ──
    this.camera.follow(this.plane.position);

    // ── 地形加载 ──
    this.world.update(
      this.plane.position.x,
      this.plane.position.y,
      this.camera.viewRadius,
    );

    // ── 教程数据收集与推进 ──
    //
    // 【必须按模式隔离】
    // 之前这里是无条件调用的，导致教程系统在正式关卡里也在运行：
    //   - 教程会推进自己的步骤状态（干扰正式关卡的锁定/瞄准逻辑）
    //   - 教程推进到"机枪"步骤时，assistTutorialTargets 会在正式关卡里
    //     生成绕圈靶机 —— 这就是"正式关卡里仍有教学靶机"的根因。
    if (this.mode === 'tutorial') {
      this.updateTutorial(dt);
    } else {
      // 正式关卡不跑教程，但"上一帧位置"仍要维护，
      // 否则切回教学模式时飞行距离会算错
      this.lastPlanePosition.set(this.plane.position.x, this.plane.position.y);
    }
  }

  /**
   * 收集教程所需的数据并推进教程进度。
   */
  private updateTutorial(dt: number): void {
    const ctx = this.tutorial.context;

    // 累计飞行距离
    ctx.distanceFlown += Vec2.distance(
      this.plane.position,
      this.lastPlanePosition,
    );
    this.lastPlanePosition.set(this.plane.position.x, this.plane.position.y);

    // 节流阀
    ctx.throttle = this.plane.throttle;

    // 紧急加速次数
    if (this.boosting && !this.wasBoosting) ctx.boostCount++;
    this.wasBoosting = this.boosting;

    // 过载
    ctx.gForce = this.gForce;

    // 锁定信息
    ctx.lock = this.lock.info;

    // 导弹发射数
    if (this.missileSystem.missiles.length > this.lastMissileCount) {
      ctx.missilesFired +=
        this.missileSystem.missiles.length - this.lastMissileCount;
    }
    this.lastMissileCount = this.missileSystem.missiles.length;

    // 雷达是否发现目标：扫描线扫过任意目标即算发现
    if (!ctx.radarDetected && this.radarHasDetected) {
      ctx.radarDetected = true;
    }

    // 教程完成的那一瞬间退出扫描模式，避免玩家完成后还带着锁定框。
    //
    // 注意：这里必须只在"刚刚完成"时执行一次。
    // 如果写成"教程已完成后就强制关闭"，玩家完成教程后按 S 想用扫描模式
    // 会被立刻关掉 —— 雷达和导弹就永远用不了了。
    if (this.tutorial.completed && !this.tutorialCompletedHandled) {
      this.tutorialCompletedHandled = true;
      if (this.lock.scanning) {
        this.lock.toggleScanning();
      }
    }

    this.tutorial.update(dt);

    // ── 教程辅助：把靶机放到玩家前方 ──
    // 教学关卡必须保证玩家找得到目标。否则"击毁一架靶机"
    // 这种要求会变成碰运气，而不是教学。
    this.assistTutorialTargets();
  }

  /**
   * 教程辅助：确保前方有靶机。
   *
   * 做法：
   *   1. 找一个存活靶机
   *   2. 把它移到玩家前方 420 像素处（屏幕上清晰可见）
   *   3. 改成直线巡逻模式，路线横穿玩家前方
   *
   * 这样无论玩家怎么飞，都能在视野里找到靶机。
   */
  private assistTutorialTargets(): void {
    const stepId = this.tutorial.current?.id;
    // 只有需要打靶机的步骤才需要辅助
    if (stepId !== 'gun' && stepId !== 'missile') return;

    // 找一个存活靶机；没有就生成一个专供教程的
    let target = this.targets.find((t) => !t.destroyed);
    if (!target) {
      target = this.spawnTutorialTarget();
    }

    // 距离玩家太远（> 900px）就拉近
    const dist = Vec2.distance(target.position, this.plane.position);
    if (dist > 900) {
      // 放在玩家前方 420px，方向沿机头
      target.position.set(
        this.plane.position.x + Math.cos(this.plane.heading) * 420,
        this.plane.position.y + Math.sin(this.plane.heading) * 420,
      );
    }

    // 教学阶段的靶机改成直线横穿，速度减半。
    //
    // 为什么？
    //   圆周/八字运动的靶机一直在变向，新手很难持续跟枪瞄准，
    //   结果就是"怎么都打不中"而不是"我学会了打移动目标"。
    //   直线慢速横穿给了玩家足够的反应时间，
    //   而提前量圈依然有意义（目标仍在移动）。
    // 改成"绕玩家转圈"模式。
    //
    // 为什么不用直线横穿？
    //   直线横穿的靶机会被追上，飞机直接撞上去（距离只剩几像素），
    //   子弹从枪口射出时和目标方向相反，全都打空。
    //   绕圈则保证靶机始终在视野内、保持固定距离、不会撞上玩家。
    target.variant = 'escort';
    target.escortCenter.set(this.plane.position.x, this.plane.position.y);
    target.escortRadius = 420;
    target.escortAngle = Math.atan2(
      target.position.y - this.plane.position.y,
      target.position.x - this.plane.position.x,
    );
    target.tutorialSlow = true;
  }

  /** 生成一个专供教程使用的靶机 */
  private spawnTutorialTarget(): Target {
    const pos = new Vec2(
      this.plane.position.x + Math.cos(this.plane.heading) * 420,
      this.plane.position.y + Math.sin(this.plane.heading) * 420,
    );
    const t = createTarget(pos, 'patrol');
    t.variant = 'escort';
    t.escortCenter.set(this.plane.position.x, this.plane.position.y);
    t.escortRadius = 420;
    t.escortAngle = Math.atan2(
      pos.y - this.plane.position.y,
      pos.x - this.plane.position.x,
    );
    t.tutorialSlow = true;
    this.targets.push(t);
    return t;
  }

  /**
   * 更新所有敌机：AI 决策 → 转向 → 物理积分。
   */
  private updateEnemies(dt: number): void {
    if (this.enemies.length === 0) return;

    const ctx = this.enemyCtx;
    ctx.playerPosition.set(this.plane.position.x, this.plane.position.y);
    ctx.playerVelocity.set(
      Math.cos(this.plane.heading) * this.plane.speed,
      Math.sin(this.plane.heading) * this.plane.speed,
    );
    ctx.playerHeading = this.plane.heading;
    ctx.playerFiring = this.input.isDown(' ');
    ctx.allies = this.enemies;

    // 集结模式由关卡逻辑驱动（7-ZQ 参战时僚机全部赶来）
    if (this.mode === 'level1') {
      ctx.rallyMode = shouldRally(this.level, this.enemies);
    } else {
      ctx.rallyMode = this.rallyMode;
    }

    // 把玩家的导弹暴露给敌机 AI（Boss 需要据此规避）
    ctx.incomingMissiles = this.missileSystem.missiles;

    for (const enemy of this.enemies) {
      if (enemy.destroyed) {
        enemy.fade = Math.min(1, enemy.fade + dt / CONFIG.target.destroyFade);
        continue;
      }

      // AI 决策 → 期望速度
      const desired = updateEnemyAI(enemy, ctx, dt);

      // 转向（只改机头朝向）
      applyEnemySteering(enemy, desired, dt);

      // 物理积分（推力 + 阻力）+ 位置更新
      integrateEnemy(enemy, desired, dt);

      // 冷却计时
      if (enemy.gunCooldown > 0) enemy.gunCooldown -= dt;
      if (enemy.missileCooldown > 0) enemy.missileCooldown -= dt;

      // ── 开火决策 ──
      // 机炮：进入射程且射界内就开火（会算提前量）
      this.enemyWeapons.tryFire(
        enemy,
        ctx.playerPosition,
        ctx.playerVelocity,
        ctx.rng,
      );

      // 导弹：距离够、冷却好了就发射
      if (enemy.missileCooldown <= 0 && enemy.state === 'attack') {
        this.enemyWeapons.tryLaunchMissile(
          enemy,
          ctx.playerPosition,
          ctx.playerVelocity,
        );
      }
    }

    // ── 敌机弹丸更新与命中判定 ──
    const damage = this.enemyWeapons.update(
      dt,
      ctx.playerPosition,
      ctx.playerVelocity,
      PLAYER_HIT_RADIUS,
    );
    if (damage > 0) {
      damagePlayer(this.health, damage);
      // 玩家死亡 → 失控坠毁
      if (this.health.dead && this.phase === 'flying') {
        this.phase = 'stalling';
        this.crash.debrisPosition = this.plane.position.clone();
      }
    }

    // 玩家生命值状态更新
    updateHealth(this.health, dt);

    // 清理已消散的敌机
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (this.enemies[i].destroyed && this.enemies[i].fade >= 1) {
        this.enemies.splice(i, 1);
      }
    }
  }

  /**
   * 发射导弹。
   *
   * 从机头发射，锁定当前目标。
   * 发射后需要重新锁定（下一发要重新扫 3 秒）。
   */
  private fireMissile(): void {
    if (this.missileSystem.isEmpty) return;

    const muzzle = computeMuzzlePosition(
      this.plane.position,
      this.plane.heading,
      CONFIG.plane.size * 0.9,
      this.muzzlePos,
    );

    const target = this.lock.target;
    this.missileSystem.launch(muzzle, this.plane.heading, target);
    this.lock.onFired();
    this.missileCooldown = 0.8; // 发射后短暂冷却，防止连发
  }

  /**
   * 子弹命中检测。
   *
   * 用圆-圆距离判定：子弹位置与靶机中心距离小于靶机半径即命中。
   *
   * 【潜在问题：高速子弹会"穿过"目标】
   * 子弹速度 1600 px/s，一帧（1/60 秒）能移动约 27 像素，
   * 而靶机半径只有 13 像素。如果只判定帧末位置，
   * 子弹可能正好从靶机边缘"跳"过去而没检测到命中。
   *
   * 解决办法：判定"本帧起点到终点"的线段到靶机中心的距离，
   * 而不是只看终点。这是连续碰撞检测（CCD）的简化版。
   */
  private checkBulletHits(): void {
    const bullets = this.gun.bullets.list;

    for (let bi = bullets.length - 1; bi >= 0; bi--) {
      const b = bullets[bi];

      // ── 先检测智能敌机（正式关卡的目标）──
      let hitSomething = false;
      for (const e of this.enemies) {
        if (e.destroyed) continue;

        const radius = e.size * 0.55;
        if (
          !segmentHitsCircle(
            b.prevX,
            b.prevY,
            b.position.x,
            b.position.y,
            e.position.x,
            e.position.y,
            radius,
          )
        ) {
          continue;
        }

        // 命中敌机
        e.hp -= b.damage;
        this.bossDamagedThisFrame = this.bossDamagedThisFrame || e.isBoss;

        if (e.hp <= 0) {
          e.hp = 0;
          e.destroyed = true;
          // 击毁 → 爆炸特效
          this.explosions.explode(e.position, e.isBoss ? 40 : 24, () =>
            this.rng(),
          );
          // 记录击毁统计
          this.enemiesKilled++;
        } else if (e.hp < e.maxHp) {
          // 受损但未击毁 → 小火花
          this.explosions.explode(e.position, 6, () => this.rng(), 70);
        }

        hitSomething = true;
        break;
      }

      if (hitSomething) {
        // 移除这颗子弹（swap-and-pop）
        const last = bullets.pop()!;
        if (bi < bullets.length) bullets[bi] = last;
        continue;
      }

      // ── 再检测教程靶机 ──
      for (const t of this.targets) {
        if (t.destroyed) continue;

        const radius = CONFIG.target.size * 0.55;
        if (
          !segmentHitsCircle(
            b.prevX,
            b.prevY,
            b.position.x,
            b.position.y,
            t.position.x,
            t.position.y,
            radius,
          )
        ) {
          continue;
        }

        // 命中
        t.hp -= b.damage;
        if (t.hp <= 0) {
          t.hp = 0;
          t.destroyed = true;
          // 通知教程：机枪击杀
          this.tutorial.onKill(false);
          // 击毁 → 生成爆炸粒子
          this.explosions.explode(t.position, 22, () => this.rng());
        }

        // 移除这颗子弹（swap-and-pop）
        const last = bullets.pop()!;
        if (bi < bullets.length) bullets[bi] = last;
        break;
      }
    }
  }

  render(): void {
    const { ctx } = this;

    // Canvas 2D 不记事，每帧先擦干净
    ctx.clearRect(0, 0, this.width, this.height);

    // 地面
    drawGround(ctx, this.camera, this.world, this.width, this.height);

    // 世界层（用世界坐标绘制）
    ctx.save();
    this.camera.applyTo(ctx);

    // 靶机
    for (const t of this.targets) {
      drawTarget(ctx, t, CONFIG.target.hp);
    }

    // 敌机
    for (const enemy of this.enemies) {
      drawEnemy(ctx, enemy);
      const flash = this.enemyWeapons.muzzleFlash.get(enemy);
      if (flash !== undefined) drawEnemyMuzzleFlash(ctx, enemy, flash);
    }

    // 敌机弹丸
    drawEnemyBullets(ctx, this.enemyWeapons.bullets);
    drawEnemyMissiles(ctx, this.enemyWeapons.missiles);

    // 导弹与尾迹
    drawMissiles(ctx, this.missileSystem.missiles);

    // 锁定框（画在世界层，跟着目标走）
    if (this.lock.scanning && this.lock.target) {
      drawLockReticle(
        ctx,
        this.lock.target,
        this.lock.progress,
        this.lock.locked,
      );
    }

    // 爆炸粒子
    this.explosions.draw(ctx);

    // 子弹
    drawBullets(ctx, this.gun.bullets.active);

    // 瞄准辅助（需要目标数据，放在子弹之后画，保证在最上层）
    // 正式关卡瞄准敌机，教程瞄准靶机
    computeAimAssist(
      this.plane.position,
      this.plane.heading,
      this.reticleWorld,
      this.mode === 'level1' ? this.enemies : this.targets,
      AIM_CONE_ANGLE,
      AIM_RANGE,
      this.aimResult,
    );
    drawAimAssist(ctx, {
      shooter: this.plane.position,
      heading: this.plane.heading,
      reticle: this.reticleWorld,
      target: this.aimResult.target,
      leadPoint: this.aimResult.leadPoint,
    });

    // 飞机（无敌时闪烁）
    if (!isPlayerFlashing(this.health)) {
      drawPlane(ctx, this.plane, {
        damaged:
          this.phase === 'stalling' ||
          this.health.hp < this.health.maxHp * 0.35,
        overload: this.gForce.overThreshold,
      });
    }

    ctx.restore();

    // HUD
    drawHud(ctx, this.width, this.height, {
      speed: this.plane.speed,
      heading: this.plane.heading,
      throttle: this.plane.throttle,
      gForce: this.gForce,
      stamina: this.stamina,
      ammo: this.gun.ammo,
      missiles: this.missileSystem.ammo,
      controllable: this.phase === 'flying',
    });

    // ── 玩家生命值 ──
    drawPlayerHealth(ctx, this.width, this.health);
    drawPlayerDamageFeedback(ctx, this.width, this.height, this.health);

    // ── 关卡界面 ──
    if (this.mode === 'level1') {
      // 简报 / 结算
      if (
        this.level.phase === 'briefing' ||
        this.level.phase === 'victory' ||
        this.level.phase === 'defeat'
      ) {
        drawBriefing(
          ctx,
          this.width,
          this.height,
          this.level.phase,
          this.level.resultTimer,
        );
      } else {
        // 关卡进度（右上角）
        const progress = getLevelProgress(this.level, this.enemies);
        drawLevelProgress(ctx, this.width, progress);

        // ── 7-ZQ 的 Boss 标识（左上角头像 + 血条）──
        this.bossIndicator.draw(ctx, progress.bossAlive, progress);

        // ── 屏幕边缘的敌机方向指示器 ──
        // 敌机在 1400px 外时屏幕上完全看不到，玩家会失去方向感
        drawEnemyDirectionIndicators(
          ctx,
          this.width,
          this.height,
          this.plane.position,
          this.enemies,
        );
      }
    } else {
      // ── 教程界面 ──
      drawTutorial(ctx, this.width, this.height, this.tutorial);
    }

    // ── 雷达（左下角）──
    const radarR = CONFIG.radar.displayRadius;
    this.radar.draw(
      ctx,
      radarR + 18,
      this.height - radarR - 18,
      radarR,
      this.plane.position,
      this.plane.heading,
      this.mode === 'level1' ? this.enemies : this.targets,
    );

    // ── 扫描模式 UI ──
    if (this.lock.scanning) {
      drawScanModeCursor(
        ctx,
        this.width / 2,
        this.height / 2,
        this.lock.progress,
        this.lock.locked,
      );
      drawLockProgressBar(
        ctx,
        this.width,
        this.lock.progress,
        this.lock.locked,
      );
    }
    drawMissileCooldown(ctx, this.width, this.height, this.missileCooldown);

    // 体力过低的暗角警告
    const staminaRatio = this.stamina.value;
    const { vignetteStart } = CONFIG.gForce;
    if (staminaRatio < vignetteStart) {
      // 体力越低越暗（0=完全黑）
      const intensity = 1 - staminaRatio / vignetteStart;
      drawVignette(ctx, this.width, this.height, intensity);
    }
  }
}
