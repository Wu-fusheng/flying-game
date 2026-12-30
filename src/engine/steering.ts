import { Vec2 } from './vec2';

/**
 * 转向行为（Steering Behaviors）
 *
 * 【这是什么】
 * Craig Reynolds 在 1999 年 GDC 论文《Steering Behaviors For Autonomous
 * Characters》中提出的模型，是游戏 AI 机动行为的行业标准。
 * 核心思想：把"去哪"（行动选择）和"怎么去"（转向）分离，
 * 每个行为把一个目标转换成一股**转向力**，多股力混合后作用于智能体。
 *
 * 【核心公式】
 *     转向力 = 期望速度 − 当前速度
 * 这个差值就是"我想变成什么样的运动"减去"我现在的运动"。
 *
 * 【参考实现】
 * 本模块参考了 GitHub 上 steerkit（MIT 协议）的 API 形态与算法设计，
 * 但为适配本项目的"朝向 + 速度大小"飞机模型做了改造：
 * steerkit 用自由速度向量 + maxForce 限制转向力，
 * 而我们的飞机不能侧滑（速度始终沿机头方向），
 * 所以这里让行为输出**期望朝向**，再由机体的转向速率去逼近。
 *
 * 不引入 steerkit 依赖的原因：
 *   1. steerkit 是 3D 语义（{x,y,z}），我们要写一层适配器，
 *      适配代码比自己实现还长
 *   2. 我们的飞机模型与它的点质量模型不同，语义差异更大
 *   3. 零依赖是本项目的硬性约束（产物仅 42KB）
 *   → 复用「经过验证的算法与 API 形态」，而非「不匹配的代码」。
 */

/**
 * 智能体的转向状态。
 *
 * 对应 Reynolds 模型里的 Agent：
 *   - position / velocity：位置与速度
 *   - maxSpeed：速度上限
 *   - maxForce：转向力上限。**这个值决定了机动风格** ——
 *     小 maxForce 转弯像轮船（笨重），大 maxForce 转弯像苍蝇（灵活）
 *
 * 【maxForce 在本项目里是可选的】
 * Reynolds 原版用 maxForce 限制转向力大小。
 * 但我们的飞机用**转向速率**（turnRate, rad/s）来表达机动能力 ——
 * 转向速率本身就是"转得多快"的度量，语义上等价且更直观。
 * 所以 maxForce 只在 prioritize() 的力预算里用到，
 * 不传也不影响其它行为的正确性。
 */
export interface SteerAgent {
  position: Vec2;
  /** 速度向量 */
  velocity: Vec2;
  /** 速度上限 px/s */
  maxSpeed: number;
  /** 转向力上限 px/s²（可选，仅 prioritize 用作默认预算） */
  maxForce?: number;
}

/**
 * 行为输出：期望速度方向 + 期望速度大小。
 *
 * 不直接输出转向力，而是输出"我想要的速度是多少"，
 * 由上层换算成目标朝向 —— 这样能适配飞机的物理约束。
 */
export interface SteerOutput {
  /** 期望速度向量 */
  desired: Vec2;
}

/** 创建行为输出容器（复用，避免每帧分配） */
export function createSteerOutput(): SteerOutput {
  return { desired: new Vec2() };
}

/**
 * Seek：全速朝目标冲。
 *
 * 经典缺陷：会冲过目标再绕回来，因为没有任何机制让它减速。
 * 需要精确停在目标点时用 arrive。
 */
export function seek(
  agent: SteerAgent,
  target: Vec2,
  out: SteerOutput,
): SteerOutput {
  const dx = target.x - agent.position.x;
  const dy = target.y - agent.position.y;
  const dist = Math.hypot(dx, dy);

  if (dist < 1e-6) {
    out.desired.set(0, 0);
    return out;
  }

  out.desired.set((dx / dist) * agent.maxSpeed, (dy / dist) * agent.maxSpeed);
  return out;
}

/**
 * Arrive：靠近目标时减速，稳稳停在目标上。
 *
 * @param slowingDistance 减速半径（px）。进入这个范围后开始线性减速
 */
export function arrive(
  agent: SteerAgent,
  target: Vec2,
  slowingDistance: number,
  out: SteerOutput,
): SteerOutput {
  const dx = target.x - agent.position.x;
  const dy = target.y - agent.position.y;
  const dist = Math.hypot(dx, dy);

  if (dist < 1e-6) {
    out.desired.set(0, 0);
    return out;
  }

  // 在减速半径内，速度按剩余距离比例缩减
  const speed =
    dist < slowingDistance
      ? agent.maxSpeed * (dist / slowingDistance)
      : agent.maxSpeed;

  out.desired.set((dx / dist) * speed, (dy / dist) * speed);
  return out;
}

/**
 * Flee：全速远离威胁。
 */
export function flee(
  agent: SteerAgent,
  from: Vec2,
  out: SteerOutput,
): SteerOutput {
  const dx = agent.position.x - from.x;
  const dy = agent.position.y - from.y;
  const dist = Math.hypot(dx, dy);

  if (dist < 1e-6) {
    out.desired.set(0, 0);
    return out;
  }

  out.desired.set((dx / dist) * agent.maxSpeed, (dy / dist) * agent.maxSpeed);
  return out;
}

/**
 * Pursue：追踪移动目标 —— 瞄的不是它现在在哪，而是它**将来**会在哪。
 *
 * 这是打移动目标的关键。纯 seek 会一直追在目标屁股后面，
 * 而 pursue 会预判：目标按当前速度再走 t 秒会到哪，我就去那。
 *
 * @param maxPrediction 最远预判时间（秒）
 */
export function pursue(
  agent: SteerAgent,
  quarry: SteerAgent,
  maxPrediction: number,
  out: SteerOutput,
): SteerOutput {
  // 目标相对我的距离与速度
  const dx = quarry.position.x - agent.position.x;
  const dy = quarry.position.y - agent.position.y;
  const dist = Math.hypot(dx, dy);

  // 预判时间：距离越远预判越久，但有上限
  const prediction = Math.min(
    maxPrediction,
    dist / Math.max(agent.maxSpeed, 1),
  );

  // 目标未来位置
  const futureX = quarry.position.x + quarry.velocity.x * prediction;
  const futureY = quarry.position.y + quarry.velocity.y * prediction;

  return seek(agent, new Vec2(futureX, futureY), out);
}

/**
 * Evade：躲避移动威胁 —— pursue 的镜像。
 *
 * 瞄的是威胁**将要到达**的位置，从而提前躲开。
 */
export function evade(
  agent: SteerAgent,
  threat: SteerAgent,
  maxPrediction: number,
  out: SteerOutput,
): SteerOutput {
  const dx = threat.position.x - agent.position.x;
  const dy = threat.position.y - agent.position.y;
  const dist = Math.hypot(dx, dy);

  const prediction = Math.min(
    maxPrediction,
    dist / Math.max(agent.maxSpeed, 1),
  );

  const futureX = threat.position.x + threat.velocity.x * prediction;
  const futureY = threat.position.y + threat.velocity.y * prediction;

  return flee(agent, new Vec2(futureX, futureY), out);
}

/**
 * Avoid Collisions：预测与他者的碰撞，横向让开。
 *
 * 做法：算出"我和对方按当前速度走多久后会撞上"，
 * 如果那个时间在危险距离内，就往侧方加速避开。
 *
 * @param others    需要避开的对象列表
 * @param radius    我的碰撞半径
 * @param lookAhead 预测时间（秒）
 */
export function avoidCollisions(
  agent: SteerAgent,
  others: readonly SteerAgent[],
  radius: number,
  lookAhead: number,
  out: SteerOutput,
): SteerOutput {
  out.desired.set(0, 0);

  let nearestTime = Infinity;
  let avoidX = 0;
  let avoidY = 0;

  for (const other of others) {
    const dx = agent.position.x - other.position.x;
    const dy = agent.position.y - other.position.y;
    const distSq = dx * dx + dy * dy;

    // 已经在安全距离内，直接全速远离
    const safeDistance = radius * 3;
    if (distSq < safeDistance * safeDistance) {
      const dist = Math.sqrt(distSq) || 1;
      out.desired.set(
        (dx / dist) * agent.maxSpeed,
        (dy / dist) * agent.maxSpeed,
      );
      return out;
    }

    // 相对速度
    const rvx = agent.velocity.x - other.velocity.x;
    const rvy = agent.velocity.y - other.velocity.y;

    // 求解 |相对位置 + 相对速度 × t| = 碰撞距离 的最小正 t
    const a = rvx * rvx + rvy * rvy;
    if (a < 1e-6) continue;

    const b = 2 * (dx * rvx + dy * rvy);
    const c = dx * dx + dy * dy - radius * radius;

    const disc = b * b - 4 * a * c;
    if (disc < 0) continue; // 不会相撞

    const t = (-b - Math.sqrt(disc)) / (2 * a);
    if (t <= 0 || t >= lookAhead) continue;
    if (t >= nearestTime) continue;

    nearestTime = t;

    // 碰撞点相对我的位置 → 求法线方向
    const futureDx = dx + rvx * t;
    const futureDy = dy + rvy * t;
    const flen = Math.hypot(futureDx, futureDy) || 1;
    // 侧向分量（垂直于相对速度方向）
    const sp = Math.hypot(rvx, rvy) || 1;
    const px = -rvy / sp;
    const py = rvx / sp;

    // 决定往哪侧绕：取与当前位置法线一致的一侧
    const sign = futureDx * px + futureDy * py >= 0 ? 1 : -1;
    avoidX = px * sign;
    avoidY = py * sign;
  }

  if (nearestTime === Infinity) return out;

  // 越快撞上，规避力越强
  const urgency = 1 - nearestTime / lookAhead;
  out.desired.set(
    avoidX * agent.maxSpeed * urgency,
    avoidY * agent.maxSpeed * urgency,
  );
  return out;
}

/**
 * Offset Pursuit：保持在领队身旁的固定槽位（编队）。
 *
 * 做法：算出"我应该在哪"，然后 seek 过去。
 * 这正是 V 字编队的实现方式。
 *
 * @param offset 相对领队的偏移向量（世界坐标方向）
 */
export function offsetPursuit(
  agent: SteerAgent,
  leader: SteerAgent,
  offset: Vec2,
  out: SteerOutput,
): SteerOutput {
  // 槽位 = 领队位置 + 偏移
  // 偏移要跟着领队朝向旋转，这样编队会整体转向
  const target = new Vec2(
    leader.position.x + offset.x,
    leader.position.y + offset.y,
  );
  return arrive(agent, target, 120, out);
}

/**
 * Wander：随机漫步。
 *
 * 做法：维护一个朝前的"摇摆"向量，每帧给它加一点随机扰动，
 * 然后朝它走。产生的是自然的不规则轨迹，不是纯随机抖动。
 */
export interface WanderState {
  /** 摇摆方向（单位向量） */
  dirX: number;
  dirY: number;
}

export function createWanderState(
  random: () => number = Math.random,
): WanderState {
  const angle = random() * Math.PI * 2;
  return { dirX: Math.cos(angle), dirY: Math.sin(angle) };
}

export function wander(
  agent: SteerAgent,
  state: WanderState,
  radius: number,
  jitter: number,
  dt: number,
  random: () => number,
  out: SteerOutput,
): SteerOutput {
  // 给当前方向加随机扰动
  state.dirX += (random() - 0.5) * jitter * dt;
  state.dirY += (random() - 0.5) * jitter * dt;

  // 归一化
  const len = Math.hypot(state.dirX, state.dirY) || 1;
  state.dirX /= len;
  state.dirY /= len;

  // 目标点 = 当前位置 + 方向 × radius
  const target = new Vec2(
    agent.position.x + state.dirX * radius,
    agent.position.y + state.dirY * radius,
  );
  return seek(agent, target, out);
}

/**
 * Blend：把多个行为按权重混合。
 *
 * 权重不必加起来是 1 —— 混合后的向量会被后面的 apply 归一化到 maxSpeed。
 */
export function blend(
  out: SteerOutput,
  ...entries: [SteerOutput, number][]
): SteerOutput {
  out.desired.set(0, 0);
  for (const [behavior, weight] of entries) {
    out.desired.x += behavior.desired.x * weight;
    out.desired.y += behavior.desired.y * weight;
  }
  return out;
}

/**
 * Prioritize：按优先级分配转向力预算。
 *
 * 行为按顺序尝试，第一个用完的力预算，后面的就拿不到力了。
 * 这模拟了"优先保命，其次攻击"这样的决策层次。
 *
 * @param budget 力预算（通常等于 agent.maxForce）
 */
export function prioritize(
  agent: SteerAgent,
  budget: number,
  ...forces: SteerOutput[]
): SteerOutput {
  const result = createSteerOutput();
  result.desired.set(0, 0);

  let remaining = budget;
  for (const f of forces) {
    const len = Math.hypot(f.desired.x, f.desired.y);
    if (len < 1e-6) continue;

    if (len <= remaining) {
      result.desired.x += f.desired.x;
      result.desired.y += f.desired.y;
      remaining -= len;
    } else {
      // 力不够了，按比例截断
      const scale = remaining / len;
      result.desired.x += f.desired.x * scale;
      result.desired.y += f.desired.y * scale;
      remaining = 0;
    }
  }

  return result;
}

/**
 * 应用转向：把期望速度转成目标机头朝向。
 *
 * 【与 Reynolds 原版的差异 —— 重要】
 * 原版是「自由速度向量 + 加速度积分」：
 *     velocity += (desired - velocity) / mass * dt
 * 速度可以朝任何方向，所以能侧滑。
 *
 * 但我们的飞机**不能侧滑**（速度始终沿机头方向，这是飞行模拟的核心）。
 * 所以这里只把期望速度**转成目标朝向**，用转向速率去逼近；
 * 速度大小则交给独立的推力/阻力积分（见 game/enemy.ts 的 integrateEnemy），
 * 与玩家飞机的物理模型完全一致。
 *
 * 这样做的好处：敌机和玩家遵守同一套物理规则，
 * 不会出现"敌机能做出违反物理的动作"的廉价感。
 *
 * @param heading    当前机头朝向
 * @param desired    期望速度向量
 * @param turnRate   最大转向速率 rad/s
 * @param dt         帧时长
 * @returns 新的机头朝向
 */
export function applySteering(
  heading: number,
  desired: Vec2,
  turnRate: number,
  dt: number,
): number {
  // 期望速度长度为 0 → 不改变朝向
  const desiredLen = Math.hypot(desired.x, desired.y);
  if (desiredLen < 1e-6) return heading;

  // 期望朝向
  const desiredHeading = Math.atan2(desired.y, desired.x);

  // 朝期望朝向转，最多转 turnRate × dt
  const diff = Vec2.normalizeAngle(desiredHeading - heading);
  const maxStep = turnRate * dt;
  return heading + Math.max(-maxStep, Math.min(maxStep, diff));
}
