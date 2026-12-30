import { CONFIG } from '../engine/config';
import { Vec2 } from '../engine/vec2';
import { BulletPool } from './bullet';

/**
 * 机枪系统。
 *
 * 【射速控制为什么要用时间累积】
 * 不能写"每帧最多发一颗子弹" —— 那样 144fps 屏幕射速会变成 144 发/秒，
 * 60fps 屏幕只有 60 发/秒，同一份代码表现完全不同。
 *
 * 正确做法是累积时间：
 *     accumulator += dt
 *     while (accumulator >= 每发间隔) { 发弹; accumulator -= 每发间隔 }
 * 这样无论帧率多少，实际射速都是每秒 fireRate 发。
 */
export class Gun {
  /** 剩余弹药 */
  ammo: number;
  /** 子弹池 */
  readonly bullets = new BulletPool();
  /** 上次发射距今的时间累积 */
  private accumulator = 0;
  /** 枪口闪光剩余时间（秒），用于绘制 */
  muzzleFlash = 0;
  /** 本帧发射的子弹数（供音效/特效用） */
  shotsFired = 0;

  constructor(initialAmmo = CONFIG.gun.initialAmmo) {
    this.ammo = initialAmmo;
  }

  get isEmpty(): boolean {
    return this.ammo <= 0;
  }

  /**
   * 更新并开火。
   *
   * @param dt      距上一帧的秒数
   * @param firing  是否正在开火（按住空格）
   * @param muzzle  枪口位置（世界坐标）
   * @param heading 发射方向（弧度）
   */
  update(dt: number, firing: boolean, muzzle: Vec2, heading: number): void {
    this.shotsFired = 0;

    // 枪口闪光衰减
    if (this.muzzleFlash > 0) {
      this.muzzleFlash = Math.max(0, this.muzzleFlash - dt);
    }

    if (!firing || this.isEmpty) {
      // 不开火时清空累积，避免恢复开火时突然连发
      this.accumulator = 0;
      return;
    }

    const interval = 1 / CONFIG.gun.fireRate;
    this.accumulator += dt;

    // 一次更新可能跨过多发（比如掉帧后的补帧），所以用 while。
    // guard 防止极端情况下（dt 被钳制后仍累积过多）死循环。
    let guard = 0;
    while (this.accumulator >= interval && this.ammo > 0 && guard < 10) {
      this.accumulator -= interval;
      guard++;
      this.ammo--;
      this.muzzleFlash = 0.05;
      this.shotsFired++;
      this.bullets.fire(muzzle, heading);
    }
  }

  /** 补弹 */
  addAmmo(amount: number): void {
    this.ammo = Math.min(CONFIG.gun.initialAmmo, this.ammo + amount);
  }

  /** 更新子弹飞行。bounds 相对摄像机中心计算 */
  updateBullets(dt: number, bounds?: number, centerX = 0, centerY = 0): void {
    this.bullets.update(dt, bounds, centerX, centerY);
  }
}

/**
 * 计算枪口位置。
 *
 * 子弹应该从机头前端射出，而不是飞机中心 —— 否则子弹会"穿"过机头，
 * 视觉上像是从身体里射出来的。
 *
 * @param planePosition 飞机位置
 * @param heading       机头朝向
 * @param offset        距机头的距离（像素）
 * @param out           结果写入这个向量
 */
export function computeMuzzlePosition(
  planePosition: Vec2,
  heading: number,
  offset: number,
  out: Vec2,
): Vec2 {
  return out.set(
    planePosition.x + Math.cos(heading) * offset,
    planePosition.y + Math.sin(heading) * offset,
  );
}
