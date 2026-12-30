import { CONFIG } from '../engine/config';
import { Vec2 } from '../engine/vec2';
import type { AimableTarget } from './targettype';

/**
 * 导弹。
 *
 * 【比例导引（Proportional Navigation）】
 * 这是真实的空对空导弹制导原理，也是行业标准做法。
 *
 * 直觉解释：
 *   简单追踪（"始终朝目标飞"）在目标横向移动时永远打不中 ——
 *   因为导弹总在目标后面追，路径是一个永远追不上的螺旋。
 *
 *   比例导引的思路：导弹不朝目标飞，而是朝"目标相对我正在旋转的方向"转。
 *   数学上：
 *     LOS      = 目标位置 - 导弹位置      （视线向量）
 *     R        = |LOS|                    （距离）
 *     LOS_rate = (LOS × ΔV) / R²           （视线角速度，二维叉积）
 *     加速度   = N × 导弹速度方向 × LOS_rate
 *
 *   N 是比例导引常数（navigation constant）。N 越大追得越紧，
 *   但超过某个值会震荡（导弹在目标两侧来回摆动而打不中）。
 *   实战常用 N = 3~5，我们取 4。
 *
 * 【为什么不能简单地朝目标位置转向】
 * 那样导弹路径是"追尾螺旋"，目标横向移动时永远差一点点。
 * 比例导引会让导弹走一条"前置拦截线"，直接迎向目标的未来位置。
 */
export interface Missile {
  position: Vec2;
  /** 速度向量 */
  velocity: Vec2;
  /** 当前速度大小 */
  speed: number;
  /** 朝向（弧度） */
  heading: number;
  /** 锁定目标（击毁后变 null） */
  target: AimableTarget | null;
  /** 剩余存活时间 */
  life: number;
  /** 是否已命中 */
  hit: boolean;
  /** 已飞行时间 */
  age: number;
  /** 尾迹采样点（用于绘制） */
  trail: Vec2[];
  /** 命中后的消散时间（秒）。命中瞬间不立刻消失，让玩家看到命中的过程 */
  hitFade: number;
  /** 命中造成的伤害 */
  damage: number;
}

/** 导弹系统 */
export class MissileSystem {
  readonly missiles: Missile[] = [];
  /** 剩余导弹数 */
  ammo: number;

  constructor(initialAmmo = CONFIG.missile.initialAmmo) {
    this.ammo = initialAmmo;
  }

  get isEmpty(): boolean {
    return this.ammo <= 0;
  }

  /**
   * 发射导弹。
   *
   * @param muzzle 发射位置
   * @param heading 发射方向
   * @param target  锁定的目标
   */
  launch(
    muzzle: Vec2,
    heading: number,
    target: AimableTarget | null,
  ): Missile | null {
    if (this.isEmpty) return null;

    this.ammo--;

    const missile: Missile = {
      position: muzzle.clone(),
      velocity: Vec2.fromAngle(heading, CONFIG.missile.launchSpeed),
      speed: CONFIG.missile.launchSpeed,
      heading,
      target: target ?? null,
      life: CONFIG.missile.lifetime,
      hit: false,
      age: 0,
      trail: [],
      hitFade: 0,
      damage: CONFIG.missile.damage,
    };

    this.missiles.push(missile);
    return missile;
  }

  /** 更新所有导弹 */
  update(dt: number): void {
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.age += dt;
      m.life -= dt;

      // ── 速度：先助推加速到巡航速度 ──
      if (m.age < CONFIG.missile.boostTime) {
        // 助推段：从初速线性加速到巡航速度
        const t = m.age / CONFIG.missile.boostTime;
        m.speed =
          CONFIG.missile.launchSpeed +
          (CONFIG.missile.cruiseSpeed - CONFIG.missile.launchSpeed) * t;
      } else {
        m.speed = CONFIG.missile.cruiseSpeed;
      }

      // ── 制导 ──
      if (m.target && m.target.hp > 0) {
        this.guide(m, dt);
      }

      // ── 运动 ──
      m.velocity.set(
        Math.cos(m.heading) * m.speed,
        Math.sin(m.heading) * m.speed,
      );
      m.position.x += m.velocity.x * dt;
      m.position.y += m.velocity.y * dt;

      // ── 尾迹 ──
      m.trail.push(m.position.clone());
      if (m.trail.length > 22) m.trail.shift();

      // ── 命中后消散 ──
      if (m.hit) {
        m.hitFade -= dt;
        // 命中后导弹不再追踪，原地淡出
      } else if (m.target && m.target.hp > 0) {
        const dx = m.target.position.x - m.position.x;
        const dy = m.target.position.y - m.position.y;
        if (
          dx * dx + dy * dy <
          CONFIG.missile.hitRadius * CONFIG.missile.hitRadius
        ) {
          m.hit = true;
          // 命中后停留 0.35 秒再消失，让玩家看到命中的过程
          m.hitFade = 0.35;

          // ── 伤害计算（含 Boss 导弹抗性）──
          // 7-ZQ 有很强的导弹抗性：导弹几乎打不动它，
          // 必须用机枪才能真正击毁。详见 config 的说明。
          const multiplier = m.target.isBoss
            ? CONFIG.missile.bossDamageMultiplier
            : 1;
          m.target.hp -= m.damage * multiplier;

          // 血量归零才判定为击毁
          if (m.target.hp <= 0) {
            m.target.hp = 0;
            m.target.destroyed = true;
          }
          m.target = null;
        }
      }

      // 过期或命中消散完毕 → 移除
      if (m.life <= 0 || (m.hit && m.hitFade <= 0)) {
        this.missiles.splice(i, 1);
      }
    }
  }

  /**
   * 比例导引制导。
   *
   * @param m   导弹
   * @param dt  帧时长
   */
  private guide(m: Missile, dt: number): void {
    const t = m.target;
    if (!t) return;

    // 视线向量与距离
    const losX = t.position.x - m.position.x;
    const losY = t.position.y - m.position.y;
    const r = Math.hypot(losX, losY);
    if (r < 1) return;

    // 目标相对速度
    const dvx = t.velocity.x - m.velocity.x;
    const dvy = t.velocity.y - m.velocity.y;

    // 视线角速度：二维叉积 / R²
    // 叉积 LOS × ΔV 的 z 分量 = losX*dvy - losY*dvx
    const losRate = (losX * dvy - losY * dvx) / (r * r);

    // 比例导令：转向角速度
    //   dψ/dt = N × LOS_rate
    const turnRate = CONFIG.missile.navigationConstant * losRate;

    // 限制转向速率（导弹不是瞬间转向的）
    const maxTurn = CONFIG.missile.turnRate;
    const applied = Math.max(-maxTurn, Math.min(maxTurn, turnRate));

    m.heading += applied * dt;
  }

  /** 补弹 */
  addAmmo(amount: number): void {
    this.ammo = Math.min(CONFIG.missile.initialAmmo, this.ammo + amount);
  }

  clear(): void {
    this.missiles.length = 0;
  }
}

/**
 * 绘制导弹与尾迹。
 */
export function drawMissiles(
  ctx: CanvasRenderingContext2D,
  missiles: readonly Missile[],
): void {
  ctx.save();

  for (const m of missiles) {
    // 尾迹
    if (m.trail.length > 1) {
      ctx.strokeStyle = 'rgba(255, 200, 120, 0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(m.trail[0].x, m.trail[0].y);
      for (let i = 1; i < m.trail.length; i++) {
        ctx.lineTo(m.trail[i].x, m.trail[i].y);
      }
      ctx.lineTo(m.position.x, m.position.y);
      ctx.stroke();
    }

    // 弹体
    ctx.save();
    ctx.translate(m.position.x, m.position.y);
    ctx.rotate(m.heading);
    ctx.fillStyle = '#e8e8e8';
    ctx.strokeStyle = '#ff6b35';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(9, 0);
    ctx.lineTo(-7, 3.5);
    ctx.lineTo(-7, -3.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}
