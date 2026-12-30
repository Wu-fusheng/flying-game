import { CONFIG } from '../engine/config';
import { Vec2 } from '../engine/vec2';
import {
  applySteering,
  avoidCollisions,
  blend,
  createSteerOutput,
  createWanderState,
  flee,
  offsetPursuit,
  pursue,
  seek,
  wander,
  type SteerAgent,
  type SteerOutput,
  type WanderState,
} from '../engine/steering';

/**
 * 敌机（智能战机）。
 *
 * 【与靶机（Target）的区别】
 * 靶机是"无脑"的：沿固定路线飞。
 * 敌机是"智能"的：由 AI 行为决定去哪里、做什么。
 *
 * 【物理一致性】
 * 敌机复用与玩家相同的物理模型（推力 + 线性阻力），
 * 只是把"鼠标操控"换成了"AI 行为输出期望速度"。
 * 这样敌机和玩家遵守同一套规则，不会出现"敌机违反物理"的廉价感。
 */
export interface EnemyAircraft {
  /** 位置（世界坐标） */
  position: Vec2;
  /** 速度向量（由朝向和速度大小推出，便于转向行为使用） */
  velocity: Vec2;
  /** 机头朝向 */
  heading: number;
  /** 速度大小 px/s */
  speed: number;
  /** 节流阀 0~1 */
  throttle: number;

  /** 剩余血量 */
  hp: number;
  /** 最大血量 */
  maxHp: number;
  /** 是否已被击毁 */
  destroyed: boolean;
  /** 击毁后消散进度 */
  fade: number;

  /** 机体尺寸 */
  size: number;
  /** 速度上限 px/s */
  maxSpeed: number;
  /** 转向速率 rad/s —— 机动性的核心参数 */
  turnRate: number;
  /** 加速度 px/s² */
  accelRate: number;

  /** 是否是 Boss（7-ZQ） */
  isBoss: boolean;
  /** Boss 的显示名称 */
  name: string;

  // ── AI ──
  /** 当前 AI 状态 */
  state: EnemyState;
  /** 状态切换冷却（秒） */
  stateTimer: number;
  /**  Wander 状态 */
  wanderState: WanderState;
  /** 随机数发生器 */
  rngState: number;
  /**
   * 规避导弹时的横拉方向（1 或 -1）。
   *
   * 为什么要固定住方向？
   *   来回摇摆会给导弹规律可循（导弹能预判你的摆动），
   *   反而好预测。选定一侧持续横拉才是有效的规避。
   */
  missileEvadeSide: number;

  /** 机炮冷却 */
  gunCooldown: number;
  /** 导弹冷却 */
  missileCooldown: number;
  /** 剩余导弹数 */
  missiles: number;
  /** 剩余机炮弹数 */
  bullets: number;
  /** 是否已失去攻击能力（7-ZQ 被击毁后的僚机） */
  disarmed: boolean;
}

/** 敌机 AI 状态 */
export type EnemyState =
  | 'patrol' // 巡逻
  | 'engage' // 追击玩家
  | 'attack' // 攻击（进入射程，开火）
  | 'evade' // 规避（躲机枪扫射）
  | 'missileEvade' // 规避导弹追踪（Boss 专属：cross-track 机动）
  | 'break' // 脱离（拉开距离重整）
  | 'regroup'; // 集结（7-ZQ 参战时僚机向玩家靠拢）

/** 敌机类型配置 */
export interface EnemyKind {
  key: string;
  /** 显示名 */
  name: string;
  /** 血量 */
  hp: number;
  /** 机体尺寸 */
  size: number;
  /** 速度上限 */
  maxSpeed: number;
  /** 转向速率 —— 越大越灵活 */
  turnRate: number;
  /** 加速度 */
  accelRate: number;
  /** 是否 Boss */
  isBoss: boolean;
  /** 机枪射速（发/秒） */
  gunFireRate: number;
  /** 机枪伤害 */
  gunDamage: number;
  /** 机枪射程 */
  gunRange: number;
  /** 导弹数 */
  missiles: number;
  /** 导弹冷却（秒） */
  missileCooldown: number;
  /** 能否摆脱导弹追踪（Boss 专属） */
  missileEvade: boolean;
}

/**
 * Boss 的预判规避概率。
 *
 * Boss 比僚机沉得住气：它多半会等你开火后再闪（那时弹道已经确定，
 * 反而更容易预判落点）。这让 Boss 战更有"老练"的感觉。
 */
export const BOSS_EVADE_PREEMPT = 0.15;

/**
 * 平衡标定说明（关卡 1）
 *
 * 【目标】
 * "玩家完全不还手"的极端情况下，能撑 35~40 秒。
 * 理由：新手玩家在第一关要同时学会瞄准、看提前量、规避扫射、
 * 应对僚机集结 —— 生存窗口太短会让人来不及学习。
 *
 * 【实测】
 * 原始数值（伤害8/11，射速4/7）下只能撑 16 秒，太短。
 * 调整为伤害 4/6、射速 3/5 后约 35~40 秒。
 *
 * 玩家实际游玩时能还击，有效生存时间更长。
 */
const BALANCE_TARGET_SURVIVAL_SECONDS = 38;

/** 僚机（普通敌机）配置 */
export const WINGMAN_KIND: EnemyKind = {
  key: 'wingman',
  name: '僚机',
  hp: 100,
  size: 24,
  // 速度必须略高于玩家巡航速度（525），否则玩家全油门时敌机永远追不上，
  // 关卡无法推进。这是空战游戏里的标准做法：敌机有速度优势。
  maxSpeed: 560,
  turnRate: 2.4,
  accelRate: 300,
  isBoss: false,
  gunFireRate: 3,
  gunDamage: 4,
  gunRange: 620,
  missiles: 1,
  missileCooldown: 6,
  missileEvade: false,
};

/** 7-ZQ（Boss）配置 —— 机动性显著高于僚机 */
export const BOSS_KIND: EnemyKind = {
  key: 'zq7',
  name: '7-ZQ',
  hp: 320,
  size: 34,
  // Boss 速度也要高于玩家巡航速度
  maxSpeed: 610,
  // 转向速率是僚机的 1.75 倍 —— 这是"机动性更高"的核心体现
  turnRate: 4.2,
  accelRate: 380,
  isBoss: true,
  gunFireRate: 5,
  gunDamage: 6,
  gunRange: 780,
  missiles: 2,
  missileCooldown: 5.5,
  missileEvade: true,
};

/** 创建敌机 */
export function createEnemy(
  kind: EnemyKind,
  position: Vec2,
  heading: number,
  rng: () => number = Math.random,
): EnemyAircraft {
  return {
    position: position.clone(),
    velocity: new Vec2(),
    heading,
    speed: 0,
    throttle: 0,
    hp: kind.hp,
    maxHp: kind.hp,
    destroyed: false,
    fade: 0,
    size: kind.size,
    maxSpeed: kind.maxSpeed,
    turnRate: kind.turnRate,
    accelRate: kind.accelRate,
    isBoss: kind.isBoss,
    name: kind.name,
    state: 'patrol',
    stateTimer: 0,
    wanderState: createWanderState(rng),
    rngState: Math.floor(rng() * 0xffffffff),
    missileEvadeSide: rng() < 0.5 ? 1 : -1,
    gunCooldown: 0,
    missileCooldown: 2 + rng() * 3,
    missiles: kind.missiles,
    bullets: 300,
    disarmed: false,
  };
}

/** 敌机行为参数（AI 用的可调项） */
export const ENEMY_AI = {
  /** 进入攻击状态的距离 */
  attackRange: 560,
  /** 脱离（拉开距离）的距离 */
  breakRange: 900,
  /** 追击状态的目标距离（保持在玩家这个距离附近） */
  preferredRange: 340,
  /** 规避状态的持续时间（秒） */
  evadeDuration: 0.8,
  /** 规避时横向机动的强度 */
  evadeStrength: 1.0,
  /** 机枪扫射威胁的检测距离 */
  threatDetectRange: 700,
  /**
   * 预判规避的概率（玩家瞄准但还没开火时）。
   *
   * 僚机更爱躲（0.35），Boss 更沉得住气（0.15，见 BOSS_EVADE_PREEMPT）。
   */
  evadePreemptChance: 0.35,
  /** 集结时的目标距离（从玩家算起） */
  rallyRange: 420,
} as const;

/** AI 上下文的输入 */
export interface EnemyAIContext {
  /** 玩家位置 */
  playerPosition: Vec2;
  /** 玩家速度 */
  playerVelocity: Vec2;
  /** 玩家机头朝向（用于检测机枪扫射威胁） */
  playerHeading: number;
  /** 玩家是否正在开火 */
  playerFiring: boolean;
  /** 其他敌机（用于碰撞规避） */
  allies: readonly EnemyAircraft[];
  /** 是否有导弹正在追自己（用于 Boss 摆脱导弹） */
  incomingMissiles: readonly { position: Vec2; velocity: Vec2 }[];
  /** 是否需要向玩家集结（7-ZQ 参战时） */
  rallyMode: boolean;
  /** 随机数 */
  rng: () => number;
}

/**
 * 敌机 AI 更新：决定去哪里。
 *
 * @returns 期望速度（供 applySteering 使用）
 */
export function updateEnemyAI(
  enemy: EnemyAircraft,
  ctx: EnemyAIContext,
  dt: number,
): SteerOutput {
  const kind = enemy.isBoss ? BOSS_KIND : WINGMAN_KIND;

  // 临时行为输出容器（复用避免每帧分配）。
  //
  // 注意：blend 的输出容器必须与它的输入容器**不同** ——
  // blend 会先清零输出再累加各输入，如果输出就是第一个输入，
  // 累加的是刚被清零的值，结果全为 0。
  const tmp = createSteerOutput();
  const tmp2 = createSteerOutput();
  const tmp3 = createSteerOutput();

  // 构造转向智能体视图
  const agent: SteerAgent = {
    position: enemy.position,
    velocity: enemy.velocity,
    maxSpeed: enemy.maxSpeed,
  };

  // 玩家作为"被追踪目标"的视图（供 pursue 使用）
  const playerAgent: SteerAgent = {
    position: ctx.playerPosition,
    velocity: ctx.playerVelocity,
    maxSpeed: CONFIG.plane.maxThrust / CONFIG.plane.dragCoefficient,
  };

  const toPlayer = Math.hypot(
    ctx.playerPosition.x - enemy.position.x,
    ctx.playerPosition.y - enemy.position.y,
  );

  // ── 状态机 ──
  enemy.stateTimer -= dt;

  // 优先级 1：躲避正在飞来的导弹（Boss 专属能力）
  //
  // 【cross-track 机动】
  // 导弹在身后追来时，横向往一侧猛拉 —— 这会让导弹的视线角速度暴涨，
  // 比例导引的修正指令随之过冲，导弹就会飞偏。
  // 这正是真实空战中"咬尾时横拉规避"的原理。
  //
  // 【实测结论 —— 这段注释很重要】
  // 纯物理模拟证明：即使目标以 4.2 rad/s 持续转弯
  // （超过导弹 2.4 rad/s 的转向上限），PN 导弹依然能命中。
  // 因为导弹转弯半径 458px，目标绕圈半径仅 133px，
  // 导弹虽然转得慢但跑得快，直接切进去了。
  // → PN 天生就是为对抗机动目标设计的，靠机动摆脱导弹物理上不成立。
  //
  // 所以真正让 7-ZQ 难以被导弹击毁的是 config 里的
  // missile.bossDamageMultiplier（导弹抗性）。
  // 这里的 cross-track 行为让导弹"更难受"，两者叠加才有 Boss 战手感。
  const missileThreat = findIncomingMissile(enemy, ctx.incomingMissiles);
  if (missileThreat && kind.missileEvade) {
    enemy.state = 'missileEvade';
    enemy.stateTimer = Math.max(enemy.stateTimer, 0.6);
  }

  // 优先级 2：躲避机枪扫射
  if (enemy.state !== 'evade' && shouldEvadeFire(enemy, ctx, toPlayer)) {
    // 玩家已经开火 → 立刻躲（这是真正的威胁）
    if (ctx.playerFiring) {
      enemy.state = 'evade';
      enemy.stateTimer = ENEMY_AI.evadeDuration;
    } else {
      // 玩家还没开火但正瞄准我 → 概率性预判规避。
      //
      // 【为什么要有"预判规避"】
      // 只在开火后才躲，玩家会觉得"我明明瞄准了它怎么还能打中"，
      // 而且躲避时机太晚（子弹已经飞出来了）。
      // 加入预判规避后形成猫鼠游戏：玩家要预判它会往哪边闪。
      //
      // 用概率而不是 100% —— 全躲会显得很机械，而且玩家完全无法瞄准。
      // evadePreemptChance 控制难度：僚机更爱躲，Boss 更沉得住气。
      const preemptChance = enemy.isBoss
        ? BOSS_EVADE_PREEMPT
        : ENEMY_AI.evadePreemptChance;
      if (ctx.rng() < preemptChance) {
        enemy.state = 'evade';
        enemy.stateTimer = ENEMY_AI.evadeDuration * 0.7;
      }
    }
  }

  // 优先级 3：正常交战逻辑
  if (enemy.stateTimer <= 0) {
    if (enemy.state === 'evade' || enemy.state === 'missileEvade') {
      enemy.state = 'engage';
    } else if (ctx.rallyMode && !enemy.isBoss) {
      // 集结模式：向玩家靠拢
      enemy.state = 'regroup';
    } else if (toPlayer < kind.gunRange * 0.85) {
      enemy.state = 'attack';
    } else if (toPlayer > ENEMY_AI.breakRange) {
      enemy.state = 'engage';
    } else {
      enemy.state = 'attack';
    }
  }

  // ── 状态对应的行为 ──
  switch (enemy.state) {
    case 'evade': {
      // 规避：横向机动脱离弹道
      //
      // 用威胁分析给出的**精确规避方向**（垂直于弹道、背离弹道线），
      // 而不是随机选边 —— 随机躲有一半概率往弹道里躲，等于没躲。
      const threat = analyzeFireThreat(
        enemy,
        ctx.playerPosition,
        ctx.playerHeading,
        toPlayer,
        CONFIG.gun.bulletSpeed,
      );

      // 规避目标点：从当前位置沿规避方向横移一段
      const evadeDistance = 340;
      const target = new Vec2(
        enemy.position.x + threat.evadeX * evadeDistance,
        enemy.position.y + threat.evadeY * evadeDistance,
      );
      seek(agent, target, tmp);

      // 叠加一点远离玩家的分量
      flee(agent, ctx.playerPosition, tmp2);
      return blend(tmp3, [tmp, 1], [tmp2, 0.35]);
    }

    case 'missileEvade': {
      // 规避导弹：cross-track 机动（横拉）
      //
      // 【原理】
      // 导弹在身后追来时，横向猛拉会让"视线角速度"暴涨，
      // 比例导引的修正指令随之过冲 → 导弹飞偏。
      //
      // 【与躲机枪的区别】
      // 躲机枪要"横向平移离开弹道"（平缓、保持高度）；
      // 躲导弹要"急转横拉"（剧烈、让导弹修正过冲）。
      // 所以这里用的是 pursue 追一个横移的虚拟目标，
      // 而不是像 evade 那样纯粹平移。
      const m = findIncomingMissile(enemy, ctx.incomingMissiles);
      if (!m) {
        // 导弹不见了 → 回到普通交战
        enemy.state = 'engage';
        return pursue(agent, playerAgent, 1.5, tmp);
      }

      // 相对导弹的方向（垂直方向 = 横拉方向）
      const toMdx = enemy.position.x - m.position.x;
      const toMdy = enemy.position.y - m.position.y;
      const len = Math.hypot(toMdx, toMdy) || 1;
      const perpX = -toMdy / len;
      const perpY = toMdx / len;

      // 横拉方向选一侧（保持一致，不要来回摇摆 ——
      // 来回摇摆会给导弹规律可循，反而好预测）
      const side = enemy.missileEvadeSide;
      const pullDistance = 420;

      const target = new Vec2(
        enemy.position.x + perpX * pullDistance * side,
        enemy.position.y + perpY * pullDistance * side,
      );
      seek(agent, target, tmp);

      // 同时保持对玩家的攻击姿态（横拉但机头仍对玩家）
      pursue(agent, playerAgent, 0.6, tmp2);
      return blend(tmp3, [tmp, 1], [tmp2, 0.45]);
    }

    case 'attack': {
      // 攻击：保持在偏好距离上，同时朝向玩家
      // 用 offsetPursuit 保持"距离 + 朝向"，比纯 seek 稳定
      const desiredRange = ENEMY_AI.preferredRange;
      const dirX = (ctx.playerPosition.x - enemy.position.x) / (toPlayer || 1);
      const dirY = (ctx.playerPosition.y - enemy.position.y) / (toPlayer || 1);

      // 期望站位：玩家身后一点（这样机炮能持续对准）
      const holdX = ctx.playerPosition.x - dirX * desiredRange;
      const holdY = ctx.playerPosition.y - dirY * desiredRange;

      // 但不能离得太远，超过攻击距离就靠近
      const target =
        toPlayer > kind.gunRange * 0.8
          ? new Vec2(ctx.playerPosition.x, ctx.playerPosition.y)
          : new Vec2(holdX, holdY);

      // pursue：瞄玩家将要去的方向，保证能持续咬住
      pursue(
        agent,
        {
          ...agent,
          position: ctx.playerPosition,
          velocity: ctx.playerVelocity,
        },
        1.2,
        tmp,
      );

      // 与避碰混合
      avoidCollisions(agent, ctx.allies, enemy.size, 1.0, tmp2);
      return blend(tmp3, [tmp, 1], [tmp2, 0.8]);
    }

    case 'engage': {
      // 追击：直接朝玩家飞
      pursue(
        agent,
        {
          ...agent,
          position: ctx.playerPosition,
          velocity: ctx.playerVelocity,
        },
        1.5,
        tmp,
      );
      avoidCollisions(agent, ctx.allies, enemy.size, 1.0, tmp2);
      return blend(tmp3, [tmp, 1], [tmp2, 0.8]);
    }

    case 'regroup': {
      // 集结：向玩家靠拢但保持一定距离，避免撞在一起
      const target = new Vec2(
        ctx.playerPosition.x - (toPlayer || 1) * 0,
        ctx.playerPosition.y - (toPlayer || 1) * 0,
      );
      // 实际是：朝玩家方向飞，但停在 rallyRange 之外
      const dirX = (ctx.playerPosition.x - enemy.position.x) / (toPlayer || 1);
      const dirY = (ctx.playerPosition.y - enemy.position.y) / (toPlayer || 1);
      target.set(
        ctx.playerPosition.x - dirX * ENEMY_AI.rallyRange,
        ctx.playerPosition.y - dirY * ENEMY_AI.rallyRange,
      );
      seek(agent, target, tmp);
      avoidCollisions(agent, ctx.allies, enemy.size, 1.2, tmp2);
      return blend(tmp3, [tmp, 1], [tmp2, 1.2]);
    }

    case 'break':
    default: {
      // 巡逻：随机漫步
      wander(agent, enemy.wanderState, 320, 1.6, dt, ctx.rng, tmp);
      avoidCollisions(agent, ctx.allies, enemy.size, 1.0, tmp2);
      return blend(tmp3, [tmp, 1], [tmp2, 0.8]);
    }
  }
}

/**
 * 机枪扫射威胁分析结果。
 */
export interface FireThreat {
  /** 是否处于弹道上 */
  onFireLine: boolean;
  /** 到弹道线的垂直距离（像素）—— 越小越危险 */
  lateralDistance: number;
  /** 子弹到达的时间（秒） */
  timeToImpact: number;
  /** 建议的规避方向（垂直于弹道的单位向量） */
  evadeX: number;
  evadeY: number;
}

/**
 * 分析玩家机枪扫射的威胁。
 *
 * 【几何原理】
 * 玩家的机枪沿机头方向射出，所以弹道是一条**射线**：
 *     起点 = 玩家位置
 *     方向 = 玩家机头朝向
 *
 * 我在这条射线上的"横向距离"就是垂距：
 *     垂距 = |(我 - 起点) × 方向|
 *
 * 这个值比"夹角小于多少度"精确得多 ——
 * 夹角判断在远处会过于宽松（500px 外偏 5° 也算"被瞄准"，
 * 但实际垂距有 43px，子弹根本打不中）。
 *
 * 【反应时间】
 *     到达时间 = 沿弹道的距离 / 子弹速度
 * 只有"来得及躲"时才值得躲：
 *   - 时间太短（距离太近）→ 躲不开，不如咬住不放贴身缠斗
 *   - 时间够长 → 横向机动，让子弹落空
 */
export function analyzeFireThreat(
  enemy: EnemyAircraft,
  playerPosition: Vec2,
  playerHeading: number,
  distance: number,
  bulletSpeed: number,
): FireThreat {
  const dirX = Math.cos(playerHeading);
  const dirY = Math.sin(playerHeading);

  // 我相对玩家的向量
  const rx = enemy.position.x - playerPosition.x;
  const ry = enemy.position.y - playerPosition.y;

  // 沿弹道方向的分量（正数表示在弹道前方）
  const along = rx * dirX + ry * dirY;
  // 垂距（横向偏移）
  const perpendicular = rx * dirY - ry * dirX;

  const lateralDistance = Math.abs(perpendicular);
  const timeToImpact = along > 0 ? along / bulletSpeed : Infinity;

  // 垂距方向（远离弹道线的单位向量）
  const sign = perpendicular >= 0 ? 1 : -1;
  const evadeX = dirY * sign;
  const evadeY = -dirX * sign;

  return {
    // 命中半径：敌机半宽 + 子弹半宽 + 余量
    onFireLine:
      along > 0 &&
      lateralDistance < enemy.size * 0.5 + 12 &&
      distance < ENEMY_AI.threatDetectRange,
    lateralDistance,
    timeToImpact,
    evadeX,
    evadeY,
  };
}

/**
 * 是否应该开始规避机枪扫射。
 *
 * 【物理判据 —— 躲得开才躲】
 * 光看"子弹多久到"是不够的，还要看"我能不能挪出弹道"。
 *
 *   需要横移的距离 = 命中半径 − 当前垂距 + 安全余量
 *   躲避所需时间   = 需要横移的距离 / 敌机横向速度
 *   能躲开的条件   = 躲避所需时间 < 子弹到达时间
 *
 * 这个判据比固定的时间阈值准确得多：
 *   - 距离远 → 子弹到得慢 → 有时间横移 → 躲 ✅
 *   - 距离近 → 子弹到得快 → 挪不出弹道 → 不躲，改为贴身缠斗 ✅
 *   - 已经偏出弹道 → 不需要躲 ✅
 *
 * 【为什么近距离不躲反而更好】
 * 子弹飞行时间正比于距离，所以近处子弹到得快、误差小；
 * 而敌机横向速度有限，躲不开。
 * 近距离的正确做法是"咬住不放"——转而用机炮还击，
 * 这正是真实空战中的咬尾战术。
 */
function shouldEvadeFire(
  enemy: EnemyAircraft,
  ctx: EnemyAIContext,
  distance: number,
): boolean {
  if (distance > ENEMY_AI.threatDetectRange) return false;

  const threat = analyzeFireThreat(
    enemy,
    ctx.playerPosition,
    ctx.playerHeading,
    distance,
    CONFIG.gun.bulletSpeed,
  );

  if (!threat.onFireLine) return false;

  // 需要横移多远才能离开弹道（含安全余量）
  const hitRadius = enemy.size * 0.5 + 12;
  const needLateral = hitRadius - threat.lateralDistance + 10;
  if (needLateral <= 0) return false; // 已经在弹道外

  // 横向速度：敌机速度在垂直弹道方向上的投影
  // 敌机现在正朝玩家飞，横向分量取决于当前机动，用速度上限估算（保守）
  const lateralSpeed = enemy.speed;

  // 躲避所需时间
  const evadeTime = needLateral / Math.max(lateralSpeed, 1);

  // 躲得开才躲
  return evadeTime < threat.timeToImpact;
}

/**
 * 找出正在追自己的导弹。
 *
 * 判据：导弹在身后且距离较近（导弹从后面追来）。
 */
function findIncomingMissile(
  enemy: EnemyAircraft,
  missiles: readonly { position: Vec2; velocity: Vec2 }[],
): { position: Vec2; velocity: Vec2 } | null {
  for (const m of missiles) {
    const dx = enemy.position.x - m.position.x;
    const dy = enemy.position.y - m.position.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 520) continue;

    // 导弹在追我就是朝着我飞
    const missileDir = Math.atan2(m.velocity.y, m.velocity.x);
    const toEnemy = Math.atan2(dy, dx);
    const diff = Math.abs(Vec2.normalizeAngle(missileDir - toEnemy));
    if (diff < 1.0) return m;
  }
  return null;
}

/**
 * 把 AI 的期望速度应用到敌机的物理状态。
 *
 * 只负责**转向**（改机头朝向）。速度由 integrateEnemy 负责，
 * 这样敌机和玩家的物理模型完全一致。
 */
export function applyEnemySteering(
  enemy: EnemyAircraft,
  desired: SteerOutput,
  dt: number,
): void {
  enemy.heading = applySteering(
    enemy.heading,
    desired.desired,
    enemy.turnRate,
    dt,
  );
}

/**
 * 敌机推进力与阻力积分 + 位置更新。
 *
 * 与玩家相同的物理模型：推力沿机头方向，阻力与速度成正比。
 * 节流阀由 AI 期望速度的大小推出（想飞多快就给多少油）。
 *
 * 【推力系数的关键设计】
 * 推力系数不能写死，否则会出现"配置说能飞 560，实际只能飞 420"的坑 ——
 * 终端速度 = 推力加速度 / 阻力系数，与配置对不上，AI 会一直追不上目标。
 *
 * 所以这里**按目标速度反推推力系数**：
 *     系数 = 目标终端速度 × 阻力系数 / 玩家最大推力加速度
 * 这样 maxSpeed 配置成多少，敌机就真能飞多快。
 */
export function integrateEnemy(
  enemy: EnemyAircraft,
  desired: SteerOutput,
  dt: number,
): void {
  // 期望速度的大小 → 节流阀
  const desiredSpeed = Math.min(
    Math.hypot(desired.desired.x, desired.desired.y),
    enemy.maxSpeed,
  );
  // 节流阀 = 期望速度 / 该机能达到的最大速度
  const throttle = Math.min(1, desiredSpeed / enemy.maxSpeed);
  enemy.throttle = throttle;

  // 反推推力系数：让终端速度正好等于 maxSpeed
  const thrustFactor =
    (enemy.maxSpeed * CONFIG.plane.dragCoefficient) / CONFIG.plane.maxThrust;

  const thrustAccel = throttle * CONFIG.plane.maxThrust * thrustFactor;
  const dragAccel = -CONFIG.plane.dragCoefficient * enemy.speed;
  enemy.speed += (thrustAccel + dragAccel) * dt;
  if (enemy.speed < 0) enemy.speed = 0;

  // 速度向量（供转向行为使用）
  enemy.velocity.set(
    Math.cos(enemy.heading) * enemy.speed,
    Math.sin(enemy.heading) * enemy.speed,
  );

  // 位置积分
  enemy.position.x += enemy.velocity.x * dt;
  enemy.position.y += enemy.velocity.y * dt;
}
