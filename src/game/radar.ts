import { CONFIG } from '../engine/config';
import { Vec2 } from '../engine/vec2';
import type { AimableTarget } from './targettype';

/**
 * 扫描式雷达。
 *
 * 【行业标准实现】
 * 一条从中心向外旋转的扫描线，扫过的目标会被"点亮"高亮一段时间，
 * 还没被扫到的目标显示为暗点。
 *
 * 这样做的意义：玩家能看出目标方位的**变化趋势**，
 * 而不只是一个静态罗盘。目标刚被扫过时是亮的（信息最新），
 * 越旧越暗，形成"雷达余晖"效果。
 *
 * 另外机头方向会有一个突出的扇形（这是真实雷达的"照射区"），
 * 提示玩家正前方扫描更密集。
 */
export class Radar {
  /** 扫描线当前角度 */
  private sweepAngle = 0;
  /** 每个目标的"被扫到时刻"，用于计算高亮衰减 */
  private readonly lastSweep = new Map<AimableTarget, number>();

  /** 累计时间（用于高亮衰减） */
  private time = 0;
  /** 扫描线是否已经扫到过目标（供教程判定） */
  hasDetected = false;

  update(dt: number): void {
    this.time += dt;
    this.sweepAngle += CONFIG.radar.sweepSpeed * dt;
    if (this.sweepAngle > Math.PI * 2) this.sweepAngle -= Math.PI * 2;
  }

  /**
   * 绘制雷达。
   *
   * @param ctx       绘图上下文
   * @param centerX   雷达在屏幕上的中心 x
   * @param centerY   雷达在屏幕上的中心 y
   * @param radius    雷达显示半径（屏幕像素）
   * @param playerPos 玩家世界坐标
   * @param heading   玩家朝向
   * @param targets   所有靶机
   */
  draw(
    ctx: CanvasRenderingContext2D,
    centerX: number,
    centerY: number,
    radius: number,
    playerPos: Vec2,
    heading: number,
    targets: readonly AimableTarget[],
  ): void {
    const range = CONFIG.radar.range;
    const displayR = radius;

    ctx.save();

    // ── 底：同心圆 ──
    ctx.fillStyle = 'rgba(6, 26, 20, 0.82)';
    ctx.beginPath();
    ctx.arc(centerX, centerY, displayR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(80, 220, 150, 0.30)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 3; i++) {
      ctx.beginPath();
      ctx.arc(centerX, centerY, (displayR * i) / 3, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 十字准线
    ctx.strokeStyle = 'rgba(80, 220, 150, 0.18)';
    ctx.beginPath();
    ctx.moveTo(centerX - displayR, centerY);
    ctx.lineTo(centerX + displayR, centerY);
    ctx.moveTo(centerX, centerY - displayR);
    ctx.lineTo(centerX, centerY + displayR);
    ctx.stroke();

    // ── 机头照射扇区 ──
    // 提示玩家正前方是雷达重点区域
    ctx.fillStyle = 'rgba(80, 220, 150, 0.10)';
    ctx.beginPath();
    ctx.moveTo(centerX, centerY);
    ctx.arc(centerX, centerY, displayR, heading - 0.5, heading + 0.5);
    ctx.closePath();
    ctx.fill();

    // ── 扫描线 ──
    const grad = ctx.createLinearGradient(
      centerX,
      centerY,
      centerX + Math.cos(this.sweepAngle) * displayR,
      centerY + Math.sin(this.sweepAngle) * displayR,
    );
    grad.addColorStop(0, 'rgba(80, 255, 170, 0.75)');
    grad.addColorStop(1, 'rgba(80, 255, 170, 0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(centerX, centerY);
    ctx.lineTo(
      centerX + Math.cos(this.sweepAngle) * displayR,
      centerY + Math.sin(this.sweepAngle) * displayR,
    );
    ctx.stroke();

    // ── 目标光点 ──
    for (const t of targets) {
      if (t.destroyed) continue;

      const dx = t.position.x - playerPos.x;
      const dy = t.position.y - playerPos.y;
      const dist = Math.hypot(dx, dy);

      // 超出雷达范围不显示
      if (dist > range) continue;

      // 屏幕坐标：把世界偏移按比例缩到雷达半径内
      // 注意：雷达是"上北下南"的，屏幕 y 向下 = 世界 y 向下，一致
      const sx = centerX + (dx / range) * displayR;
      const sy = centerY + (dy / range) * displayR;

      // 判断扫描线是否刚刚扫过这个目标
      const targetAngle = Math.atan2(dy, dx);
      let diff = this.sweepAngle - targetAngle;
      while (diff < 0) diff += Math.PI * 2;
      // diff 越小说明刚扫过（扫描线顺时针转，角度递减方向要留意）
      const justSwept = diff < 0.25 || diff > Math.PI * 2 - 0.25;
      if (justSwept) {
        this.lastSweep.set(t, this.time);
        // 教程用：记录"确实扫到过"
        this.hasDetected = true;
      }

      // 高亮衰减：刚扫到最亮，随时间变暗
      const last = this.lastSweep.get(t);
      const age = last === undefined ? 99 : this.time - last;
      const freshness = Math.max(0, 1 - age / CONFIG.radar.highlightDuration);

      // 红点：越新越亮越大。
      // 基础亮度提高到 0.45 —— 太暗的话玩家会以为雷达上没有目标。
      const alpha = 0.45 + freshness * 0.55;
      const r = 3.2 + freshness * 2.4;

      ctx.fillStyle = `rgba(255, 70, 70, ${alpha})`;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();

      // 刚被扫到的目标加一圈光晕
      if (freshness > 0.55) {
        ctx.strokeStyle = `rgba(255, 120, 120, ${freshness * 0.8})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(sx, sy, r + 3.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // ── 本机图标（中心）──
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(centerX, centerY - 6);
    ctx.lineTo(centerX + 4.5, centerY + 5);
    ctx.lineTo(centerX, centerY + 2.5);
    ctx.lineTo(centerX - 4.5, centerY + 5);
    ctx.closePath();
    ctx.fill();

    // 外框
    ctx.strokeStyle = 'rgba(80, 220, 150, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(centerX, centerY, displayR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }
}
