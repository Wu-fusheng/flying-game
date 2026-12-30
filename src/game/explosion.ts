import { Vec2 } from '../engine/vec2';

/**
 * 爆炸粒子。
 *
 * 【为什么用对象池】
 * 爆炸会产生几十个粒子，如果每次爆炸都 new 一堆对象，
 * 连续击毁多个目标时会产生大量垃圾，触发 GC 卡顿。
 * 预先分配好固定数量，循环复用，永不分配新对象。
 */

/** 单个粒子 */
interface Particle {
  position: Vec2;
  velocity: Vec2;
  /** 剩余存活时间 */
  life: number;
  /** 总存活时间（用于算透明度） */
  maxLife: number;
  /** 粒子半径 */
  size: number;
  /** 颜色 */
  color: string;
  /** 是否已激活 */
  active: boolean;
}

export class ExplosionPool {
  private readonly particles: Particle[] = [];
  private readonly max: number;

  constructor(max = 260) {
    this.max = max;
    for (let i = 0; i < max; i++) {
      this.particles.push({
        position: new Vec2(),
        velocity: new Vec2(),
        life: 0,
        maxLife: 1,
        size: 3,
        color: '#fff',
        active: false,
      });
    }
  }

  /**
   * 在指定位置生成一次爆炸。
   *
   * @param count  粒子数量
   * @param rng    随机数发生器（0~1）
   */
  explode(
    position: Vec2,
    count: number,
    rng: () => number,
    baseSpeed = 130,
  ): void {
    let spawned = 0;

    for (const p of this.particles) {
      if (spawned >= count) break;
      if (p.active) continue;

      // 随机方向 + 随机速度
      const angle = rng() * Math.PI * 2;
      const speed = baseSpeed * (0.35 + rng() * 0.9);

      p.position.set(position.x, position.y);
      p.velocity.set(Math.cos(angle) * speed, Math.sin(angle) * speed);
      p.maxLife = 0.55 + rng() * 0.6;
      p.life = p.maxLife;
      p.size = 2 + rng() * 4;
      // 火焰色渐变：白 → 黄 → 橙 → 红
      p.color = ExplosionPool.pickColor(rng);
      p.active = true;
      spawned++;
    }
  }

  /** 随机火焰色 */
  private static pickColor(rng: () => number): string {
    const r = rng();
    if (r < 0.3) return '#ffffff';
    if (r < 0.6) return '#ffe082';
    if (r < 0.85) return '#ff9800';
    return '#e74c3c';
  }

  /** 更新所有粒子 */
  update(dt: number): void {
    for (const p of this.particles) {
      if (!p.active) continue;

      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }

      p.position.x += p.velocity.x * dt;
      p.position.y += p.velocity.y * dt;

      // 阻力：粒子速度衰减（空气阻力）。
      // 0.12 表示每秒只剩 12% 速度 —— 偏弱，让爆炸粒子能飞得更久，
      // 视觉上更接近真实的火球扩散。
      const damping = Math.pow(0.35, dt);
      p.velocity.x *= damping;
      p.velocity.y *= damping;
    }
  }

  /** 绘制所有粒子 */
  draw(ctx: CanvasRenderingContext2D): void {
    ctx.save();

    for (const p of this.particles) {
      if (!p.active) continue;

      // 越接近死亡越透明越小
      const t = p.life / p.maxLife;
      ctx.globalAlpha = Math.min(1, t * 1.4);
      ctx.fillStyle = p.color;

      const size = p.size * (0.4 + t * 0.6);
      ctx.beginPath();
      ctx.arc(p.position.x, p.position.y, size, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = 1;
    ctx.restore();
  }

  /** 清空所有粒子 */
  clear(): void {
    for (const p of this.particles) p.active = false;
  }
}
