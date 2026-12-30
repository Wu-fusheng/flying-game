import { CONFIG } from '../engine/config';
import { Vec2 } from '../engine/vec2';

/** 靶机运动模式 */
export type TargetVariant =
  | 'patrol' // 直线巡逻（沿路径点来回）
  | 'orbit' // 圆周运动
  | 'figure8' // 八字运动
  | 'escort'; // 绕玩家转圈（教程用，保持固定距离不撞上玩家）

/**
 * 靶机（敌机）。
 *
 * 【按需求：不带智能逻辑，只沿固定路线运动】
 * 路线由一串路径点定义，靶机在这些点之间匀速直飞，
 * 到了端点就循环（或掉头）。
 *
 * 但因为路线是折线/圆形，靶机本身就在"转弯"——
 * 这让导弹的追踪逻辑有东西可追，也能验证提前量计算是否正确。
 */
export interface Target {
  position: Vec2;
  /** 速度向量（由路线方向和速度大小决定） */
  velocity: Vec2;
  /** 剩余血量 */
  hp: number;
  /** 朝向（弧度） */
  heading: number;
  /** 路线点索引（直线模式用） */
  waypointIndex: number;
  /** 路线点（直线模式用）：靶机在这些点之间来回飞 */
  waypoints: Vec2[];
  /** 是否已被击毁（正在播放消散效果） */
  destroyed: boolean;
  /** 击毁后的消散进度 0~1 */
  fade: number;
  /** 运动模式 */
  variant: TargetVariant;
  /** 是否已计为导弹击杀（避免重复计数） */
  countedAsMissileKill: boolean;
  /** 教学慢速模式：靶机速度减半，给新手更多瞄准时间 */
  tutorialSlow: boolean;
  /** 绕玩家转圈时的中心（教程用） */
  escortCenter: Vec2;
  /** 绕玩家转圈时的半径 */
  escortRadius: number;
  /** 绕玩家转圈时的角度 */
  escortAngle: number;
  /** 圆形航线的圆心与半径 */
  orbitCenter: Vec2;
  orbitRadius: number;
  orbitAngle: number;
}

/** 创建一个靶机 */
export function createTarget(
  position: Vec2,
  variant: TargetVariant = 'patrol',
  orbitCenter?: Vec2,
): Target {
  const t: Target = {
    position: position.clone(),
    velocity: new Vec2(),
    hp: CONFIG.target.hp,
    heading: 0,
    waypointIndex: 1,
    waypoints: [],
    destroyed: false,
    fade: 0,
    variant,
    countedAsMissileKill: false,
    tutorialSlow: false,
    escortCenter: position.clone(),
    escortRadius: 420,
    escortAngle: 0,
    orbitCenter: (orbitCenter ?? new Vec2()).clone(),
    orbitRadius: 260,
    orbitAngle: 0,
  };

  if (variant === 'patrol') {
    // 直线巡逻：默认给一条横穿的路线，靶机在两端之间来回飞
    t.waypoints = [
      new Vec2(position.x - 700, position.y),
      new Vec2(position.x + 700, position.y),
    ];
    t.waypointIndex = 1;
    t.heading = 0;
  } else if (variant === 'orbit') {
    // 从圆心正右方开始，切线朝下
    t.orbitAngle = 0;
    t.position.set(
      (orbitCenter ?? position).x + t.orbitRadius,
      (orbitCenter ?? position).y,
    );
    t.heading = Math.PI / 2;
  }

  updateTargetVelocity(t);
  return t;
}

/**
 * 更新靶机位置。
 *
 * 三种运动模式：
 *   0 = 直线巡逻（沿 waypoints 来回走）
 *   1 = 圆周运动（绕 orbitCenter 转圈）
 *   2 = 八字运动（两个圆心交替）
 */
export function updateTarget(target: Target, dt: number): void {
  if (target.destroyed) {
    target.fade = Math.min(1, target.fade + dt / CONFIG.target.destroyFade);
    return;
  }

  // 教学慢速：速度减半
  const speed = CONFIG.target.speed * (target.tutorialSlow ? 0.5 : 1);

  if (target.variant === 'escort') {
    // ── 绕玩家转圈 ──
    // 保持固定半径绕着玩家飞：靶机始终在视野内，
    // 又不会像直线横穿那样被玩家追上撞上。
    const omega = speed / target.escortRadius;
    target.escortAngle += omega * dt;
    target.position.set(
      target.escortCenter.x +
        Math.cos(target.escortAngle) * target.escortRadius,
      target.escortCenter.y +
        Math.sin(target.escortAngle) * target.escortRadius,
    );
    // 切线方向
    target.heading = target.escortAngle + Math.PI / 2;
  } else if (target.variant === 'orbit') {
    // ── 圆周运动 ──
    // 角速度 = 线速度 / 半径
    const omega = speed / target.orbitRadius;
    target.orbitAngle += omega * dt;
    target.position.set(
      target.orbitCenter.x + Math.cos(target.orbitAngle) * target.orbitRadius,
      target.orbitCenter.y + Math.sin(target.orbitAngle) * target.orbitRadius,
    );
    // 切线方向
    target.heading = target.orbitAngle + Math.PI / 2;
  } else if (target.variant === 'figure8') {
    // ── 八字运动 ──
    // 用两组正弦叠加，形成 ∞ 字轨迹
    const t = target.orbitAngle;
    const x = target.orbitCenter.x + Math.sin(t) * 300;
    const y = target.orbitCenter.y + Math.sin(t * 2) * 160;
    // 用位置差分求速度方向
    const nt = t + 0.01;
    const nx = target.orbitCenter.x + Math.sin(nt) * 300;
    const ny = target.orbitCenter.y + Math.sin(nt * 2) * 160;
    const dx = nx - x;
    const dy = ny - y;
    const len = Math.hypot(dx, dy) || 1;

    target.position.set(x, y);
    target.heading = Math.atan2(dy, dx);
    target.velocity.set((dx / len) * speed, (dy / len) * speed);
    target.orbitAngle += (speed * dt) / 300;
    return;
  } else {
    // ── 直线巡逻：沿路径点来回飞 ──
    if (target.waypoints.length < 2) return;

    const wp = target.waypoints[target.waypointIndex];
    const dx = wp.x - target.position.x;
    const dy = wp.y - target.position.y;
    const dist = Math.hypot(dx, dy);

    // 到达路径点（允许一步的误差范围）→ 切换到下一个点
    if (dist < speed * dt + 1) {
      target.position.set(wp.x, wp.y);
      // 两个点时来回切换，多个点时循环
      target.waypointIndex =
        target.waypoints.length === 2
          ? (target.waypointIndex + 1) % 2
          : (target.waypointIndex + 1) % target.waypoints.length;
    } else {
      // 朝路径点直飞
      target.heading = Math.atan2(dy, dx);
      target.position.x += Math.cos(target.heading) * speed * dt;
      target.position.y += Math.sin(target.heading) * speed * dt;
    }
  }

  updateTargetVelocity(target);
}

/** 根据朝向更新速度向量 */
function updateTargetVelocity(target: Target): void {
  target.velocity.set(
    Math.cos(target.heading) * CONFIG.target.speed,
    Math.sin(target.heading) * CONFIG.target.speed,
  );
}

/** 靶机是否受损（血量低于一半） */
export function isTargetDamaged(target: Target): boolean {
  return target.hp < CONFIG.target.hp * 0.5;
}

/** 距离目标中心的碰撞半径 */
export function targetHitRadius(target: Target): number {
  return CONFIG.target.size * 0.55;
}
