import { CONFIG } from '../engine/config';
import { Vec2 } from '../engine/vec2';

/**
 * 子弹。
 *
 * 【为什么子弹用固定速度而不是继承飞机的速度】
 * 子弹从枪口射出后以自己的速度飞行（真实的机枪弹初速约 800-1000 m/s，
 * 远高于飞机的巡航速度）。如果让子弹继承飞机速度+飞机速度，
 * 子弹会比预期快很多，提前量计算就全乱了。
 */
export interface Bullet {
  position: Vec2;
  /** 上一帧位置（用于连续碰撞检测） */
  prevX: number;
  prevY: number;
  /** 飞行速度大小 px/s */
  speed: number;
  /** 飞行方向（弧度） */
  heading: number;
  /** 剩余存活时间（秒） */
  life: number;
  /** 伤害 */
  damage: number;
  /** 归属：true = 玩家子弹，false = 敌机子弹 */
  fromPlayer: boolean;
}

/**
 * 线段与圆的碰撞检测。
 *
 * 【为什么需要它】
 * 子弹速度 1600 px/s，一帧能移动约 27 像素，而靶机半径只有 13 像素。
 * 如果只检查"帧末子弹位置是否在圆内"，子弹可能从靶机边缘跳过去，
 * 明明打中了却没算命中。所以要用"这一帧走过的线段"做判定。
 *
 * 做法：求圆心到线段的最近距离，与半径比较。
 *
 * @param x1,y1 线段起点
 * @param x2,y2 线段终点
 * @param cx,cy 圆心
 * @param r     半径
 */
export function segmentHitsCircle(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  cx: number,
  cy: number,
  r: number,
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;

  // 线段退化成点
  if (lenSq < 1e-9) {
    const px = cx - x1;
    const py = cy - y1;
    return px * px + py * py <= r * r;
  }

  // 圆心到直线的投影参数 t = ((C-A)·(B-A)) / |B-A|²
  let t = ((cx - x1) * dx + (cy - y1) * dy) / lenSq;
  // 钳制到 [0,1]，因为我们要的是"线段"上最近点，不是无限延长线
  t = Math.max(0, Math.min(1, t));

  // 最近点坐标
  const nx = x1 + t * dx;
  const ny = y1 + t * dy;
  const distX = cx - nx;
  const distY = cy - ny;

  return distX * distX + distY * distY <= r * r;
}

/** 子弹池：预分配对象，避免每帧 new 造成 GC 抖动 */
export class BulletPool {
  private readonly bullets: Bullet[] = [];
  private readonly maxBullets: number;

  constructor(maxBullets = 300) {
    this.maxBullets = maxBullets;
  }

  /** 只读访问（绘制用） */
  get active(): readonly Bullet[] {
    return this.bullets;
  }

  /** 可变访问（碰撞检测需要移除子弹） */
  get list(): Bullet[] {
    return this.bullets;
  }

  /**
   * 发射一颗子弹。
   *
   * @param muzzle     枪口位置（世界坐标）
   * @param heading    发射方向（弧度）
   * @param fromPlayer 归属：true = 玩家子弹，false = 敌机子弹
   * @param damage     伤害
   * @param speed      速度（敌机机炮通常比玩家机枪慢）
   * @param lifetime   存活时间
   */
  fire(
    muzzle: Vec2,
    heading: number,
    fromPlayer = true,
    damage = CONFIG.gun.damage,
    speed = CONFIG.gun.bulletSpeed,
    lifetime = CONFIG.gun.lifetime,
  ): Bullet | null {
    if (this.bullets.length >= this.maxBullets) return null;

    const bullet: Bullet = {
      position: muzzle.clone(),
      prevX: muzzle.x,
      prevY: muzzle.y,
      speed,
      heading,
      life: lifetime,
      damage,
      fromPlayer,
    };
    this.bullets.push(bullet);
    return bullet;
  }

  /**
   * 更新所有子弹并移除过期/越界的。
   *
   * @param bounds  相对**摄像机中心**的边界半径，超出即回收
   * @param centerX 摄像机中心的世界 x
   * @param centerY 摄像机中心的世界 y
   */
  update(dt: number, bounds = 4000, centerX = 0, centerY = 0): void {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      // 记录上一帧位置，供连续碰撞检测使用
      b.prevX = b.position.x;
      b.prevY = b.position.y;
      b.position.x += Math.cos(b.heading) * b.speed * dt;
      b.position.y += Math.sin(b.heading) * b.speed * dt;
      b.life -= dt;

      // 生命周期结束，或飞出边界太远 → 回收。
      //
      // 注意：这里必须相对**摄像机中心**计算距离，
      // 不能用相对世界原点的距离 —— 否则飞机飞离原点后，
      // 新生成的子弹会立刻被判定为"出界"而消失。
      const dx = b.position.x - centerX;
      const dy = b.position.y - centerY;
      if (b.life <= 0 || dx * dx + dy * dy > bounds * bounds) {
        // 用 swap-and-pop：把末尾元素挪过来再删除，比 splice 快
        const last = this.bullets.pop()!;
        if (i < this.bullets.length) this.bullets[i] = last;
      }
    }
  }

  clear(): void {
    this.bullets.length = 0;
  }
}

/**
 * 计算提前量瞄准点。
 *
 * 【提前量是什么】
 * 子弹飞得比飞机快，但目标也在移动。要打中移动目标，
 * 必须往"目标将要到达的位置"开枪，这个点叫提前量点（lead point）。
 *
 * 【怎么算】
 *   1. 子弹飞到目标需要时间 t = 距离 / 子弹速度
 *   2. 在这 t 秒里，目标会移动 目标速度 × t
 *   3. 所以提前量点 = 目标当前位置 + 目标速度 × t
 *
 * 但这里有个循环依赖：t 取决于距离，而距离又取决于提前量点。
 * 所以用迭代求解 —— 迭代 3 次精度就足够（误差 < 1%）。
 *
 * @param shooter    射击者位置
 * @param target     目标当前位置
 * @param targetVel  目标速度向量
 * @param bulletSpeed 子弹速度
 * @param out        结果写入这个向量
 */
export function computeLeadPoint(
  shooter: Vec2,
  target: Vec2,
  targetVel: Vec2,
  bulletSpeed: number,
  out: Vec2,
): Vec2 {
  // 初始猜测：直接瞄准目标当前位置
  out.set(target.x, target.y);

  // 迭代求解
  for (let i = 0; i < 3; i++) {
    const dist = Vec2.distance(shooter, out);
    const timeToImpact = dist / bulletSpeed;
    out.set(
      target.x + targetVel.x * timeToImpact,
      target.y + targetVel.y * timeToImpact,
    );
  }

  return out;
}

/**
 * 找到当前准星指向的目标。
 *
 * 判定方式：目标在准星方向上的夹角小于某个阈值，且在射程内。
 * 选夹角最小的那个作为锁定目标。
 *
 * @param shooter   射击者位置
 * @param aimDir    瞄准方向（弧度）
 * @param targets   候选目标列表
 * @param maxAngle  最大允许夹角（弧度）
 * @param maxRange 最大射程（像素）
 */
export function findTargetInCone<T extends { position: Vec2 }>(
  shooter: Vec2,
  aimDir: number,
  targets: readonly T[],
  maxAngle: number,
  maxRange: number,
): T | null {
  let best: T | null = null;
  let bestAngle = maxAngle;

  for (const t of targets) {
    const dx = t.position.x - shooter.x;
    const dy = t.position.y - shooter.y;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRange || dist < 1) continue;

    const angle = Math.atan2(dy, dx);
    const diff = Math.abs(Vec2.normalizeAngle(angle - aimDir));
    if (diff < bestAngle) {
      bestAngle = diff;
      best = t;
    }
  }

  return best;
}
