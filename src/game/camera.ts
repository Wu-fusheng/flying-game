import { Vec2 } from '../engine/vec2';

/**
 * 摄像机。
 *
 * 【核心概念】
 * 玩家操作时，飞机必须始终待在屏幕正中央 —— 否则玩家得一边操作飞机
 * 一边把视线挪回飞机上，很累。
 *
 * 实现方式不是"把飞机画在屏幕中央"，而是：
 *   屏幕坐标 = 世界坐标 - 摄像机位置 + 屏幕中心
 *
 * 也就是说，飞机在世界里移动时，是整个世界在屏幕上反向平移。
 * 这样飞机就永远在屏幕中心，而世界其他东西会正确地相对移动。
 */
export class Camera {
  /** 摄像机在世界坐标中的位置（通常就是飞机位置） */
  readonly position = new Vec2();

  private viewWidth = 0;
  private viewHeight = 0;

  setViewport(width: number, height: number): void {
    this.viewWidth = width;
    this.viewHeight = height;
  }

  /**
   * 视野半径（以较长边为准）。
   *
   * 【注意：这不是战场半径】
   * 它只描述"屏幕能看到多远"，用在地面加载范围上。
   * 弹丸的存活边界不能用它 —— 敌机可以从视口外飞入战场，
   * 视口外的弹丸会被立刻回收（曾导致打不到远处目标的 bug）。
   * 弹丸边界见 CONFIG.bullet.boundRadius。
   */
  get viewRadius(): number {
    return Math.max(this.viewWidth, this.viewHeight) * 0.75;
  }

  /** 跟随目标 */
  follow(target: Vec2): void {
    this.position.set(target.x, target.y);
  }

  /** 世界坐标 → 屏幕坐标 */
  toScreen(world: Vec2, out: Vec2): Vec2 {
    out.set(
      world.x - this.position.x + this.viewWidth / 2,
      world.y - this.position.y + this.viewHeight / 2,
    );
    return out;
  }

  /** 屏幕坐标 → 世界坐标 */
  toWorld(screenX: number, screenY: number, out: Vec2): Vec2 {
    out.set(
      screenX + this.position.x - this.viewWidth / 2,
      screenY + this.position.y - this.viewHeight / 2,
    );
    return out;
  }

  /**
   * 设置画布变换，把后续所有绘制坐标从"屏幕坐标"切换到"世界坐标"。
   *
   * 做法：平移画布原点到屏幕中心，再减去摄像机位置。
   * 之后就可以直接用世界坐标画东西了，不用每次都手动换算。
   */
  applyTo(ctx: CanvasRenderingContext2D): void {
    ctx.translate(this.viewWidth / 2, this.viewHeight / 2);
    ctx.translate(-this.position.x, -this.position.y);
  }
}
