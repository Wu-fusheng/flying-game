import { CONFIG } from '../engine/config';
import { Vec2 } from '../engine/vec2';

/**
 * 锁定框绘制。
 *
 * 【视觉设计参考空战游戏】
 * - 未锁定时：目标周围是散开的四角括号（"正在搜索"）
 * - 锁定过程中：括号向内收拢，同时画一圈进度环
 * - 锁定完成：括号收到底，变为实心高亮，并显示 "LOCKED"
 *
 * 这样玩家不用盯着文字看进度条，框的收紧本身就是反馈。
 */
export function drawLockReticle(
  ctx: CanvasRenderingContext2D,
  target: { position: Vec2; hp: number },
  progress: number,
  locked: boolean,
): void {
  const t = target.position;

  // 框的大小随锁定进度收缩：40 → 22
  const size = 40 - progress * 18;
  const color = locked ? '#ff3b30' : '#ffd60a';

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = locked ? 2.5 : 1.8;
  ctx.globalAlpha = locked ? 1 : 0.85;

  // 四角括号
  const cornerLen = 9;
  const corners: [number, number][] = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];
  for (const [sx, sy] of corners) {
    const px = t.x + sx * size;
    const py = t.y + sy * size;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px - sx * cornerLen, py);
    ctx.moveTo(px, py);
    ctx.lineTo(px, py - sy * cornerLen);
    ctx.stroke();
  }

  // 锁定进度环
  if (progress > 0 && !locked) {
    ctx.beginPath();
    ctx.arc(
      t.x,
      t.y,
      size + 8,
      -Math.PI / 2,
      -Math.PI / 2 + progress * Math.PI * 2,
    );
    ctx.strokeStyle = '#ffd60a';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // 锁定完成提示
  if (locked) {
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ff3b30';
    ctx.font = 'bold 13px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText('LOCKED  [F]', t.x, t.y - size - 8);
  }

  ctx.restore();
}

/**
 * 绘制扫描模式提示（屏幕中央的锁定框）。
 *
 * 扫描模式下，屏幕中心会出现一个锁定框，
 * 表示"把目标套进这个框里"。
 */
export function drawScanModeCursor(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  progress: number,
  locked: boolean,
): void {
  const size = 30;
  const color = locked ? '#ff3b30' : '#ffd60a';

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.globalAlpha = 0.9;

  const cornerLen = 8;
  const corners: [number, number][] = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];
  for (const [sx, sy] of corners) {
    const px = centerX + sx * size;
    const py = centerY + sy * size;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px - sx * cornerLen, py);
    ctx.moveTo(px, py);
    ctx.lineTo(px, py - sy * cornerLen);
    ctx.stroke();
  }

  // 扫描模式文字
  ctx.globalAlpha = 1;
  ctx.fillStyle = color;
  ctx.font = 'bold 13px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(
    locked ? '已锁定 — 按 F 发射' : '扫描模式 — 对准目标',
    centerX,
    centerY + size + 10,
  );

  ctx.restore();
}

/**
 * 绘制导弹锁定提示条（屏幕上方）。
 * 显示锁定进度条。
 */
export function drawLockProgressBar(
  ctx: CanvasRenderingContext2D,
  width: number,
  progress: number,
  locked: boolean,
): void {
  const barW = 180;
  const barH = 5;
  const x = width / 2 - barW / 2;
  const y = 52;

  ctx.save();

  // 底
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.fillRect(x, y, barW, barH);

  // 进度
  ctx.fillStyle = locked ? '#ff3b30' : '#ffd60a';
  ctx.fillRect(x, y, barW * progress, barH);

  // 边框
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, barW, barH);

  ctx.restore();
}

/** 导弹倒计时提示（冷却中） */
export function drawMissileCooldown(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  cooldown: number,
): void {
  if (cooldown <= 0) return;

  ctx.save();
  ctx.fillStyle = 'rgba(255, 100, 100, 0.9)';
  ctx.font = 'bold 14px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`导弹装填中 ${cooldown.toFixed(1)}s`, width / 2, height - 90);
  ctx.restore();
}

/** 供参考：锁定所需时间（秒） */
export const LOCK_DURATION = CONFIG.missile.lockTime;
