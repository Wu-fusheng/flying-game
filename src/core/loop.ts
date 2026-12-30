/**
 * 渲染循环：游戏的心跳。
 *
 * 原理：浏览器每秒刷新约 60 次（取决于显示器）。
 * requestAnimationFrame 会在每次刷新前调用我们传进去的函数，
 * 于是这个函数一秒钟执行约 60 次 —— 这就是"帧"。
 *
 * 每一帧做三件事：
 *   1. update(dt)   推进游戏状态（dt = 距上一帧过了多少秒）
 *   2. clear()      擦掉上一帧的画面
 *   3. render()     把当前状态重新画一遍
 *
 * 为什么要传 dt？
 *   假设飞机每秒飞 300 像素。如果每帧固定移动 5 像素，
 *   那么 60 帧/秒的机器上正好 300 像素/秒，但 144 帧/秒的机器上
 *   就变成 720 像素/秒 —— 同一份代码在不同电脑上跑出不同速度。
 *   改成"每帧移动 300 * dt 像素"，无论帧率多少，都是 300 像素/秒。
 */
export type UpdateFn = (dt: number) => void;
export type RenderFn = () => void;

export class GameLoop {
  private running = false;
  private lastTime = 0;
  private rafId = 0;

  constructor(
    private readonly update: UpdateFn,
    private readonly render: RenderFn,
  ) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  private readonly tick = (now: number): void => {
    if (!this.running) return;

    // dt 单位是秒。
    // 切到后台再回来时 dt 会很大（可能几十秒），物体一帧就飞出屏幕，
    // 所以限制单帧最大步长为 0.1 秒。
    const dt = Math.min((now - this.lastTime) / 1000, 0.1);
    this.lastTime = now;

    this.update(dt);
    this.render();

    this.rafId = requestAnimationFrame(this.tick);
  };
}
