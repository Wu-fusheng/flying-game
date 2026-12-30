import { CONFIG } from '../engine/config';
import type { EnemyAircraft } from './enemy';

/**
 * 敌机绘制。
 *
 * 【造型区分】
 * 僚机：红色、尖锐机头、双垂尾 —— 标准的轻型战斗机轮廓
 * 7-ZQ：深紫色、更大的机身、双发动机进气道、更大的垂尾 —— 重型机轮廓
 *
 * 视觉上必须一眼能分辨"Boss 和小兵"，这在空战游戏里至关重要，
 * 玩家需要在混战中快速分辨目标。
 */
export function drawEnemy(
  ctx: CanvasRenderingContext2D,
  enemy: EnemyAircraft,
): void {
  const s = enemy.size;
  const half = s / 2;

  ctx.save();
  ctx.translate(enemy.position.x, enemy.position.y);

  // 被击毁后淡出并放大
  if (enemy.destroyed) {
    const t = enemy.fade;
    ctx.globalAlpha = 1 - t;
    ctx.scale(1 + t * 1.4, 1 + t * 1.4);
  }

  ctx.rotate(enemy.heading);

  if (enemy.isBoss) {
    drawBossBody(ctx, half);
  } else {
    drawWingmanBody(ctx, half);
  }

  ctx.restore();

  // 血条（受伤时显示）
  if (!enemy.destroyed && enemy.hp < enemy.maxHp) {
    const ratio = Math.max(0, enemy.hp / enemy.maxHp);
    const barW = enemy.isBoss ? 40 : 24;
    const barH = 3;
    const bx = enemy.position.x - barW / 2;
    const by = enemy.position.y - half - 9;

    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(bx, by, barW, barH);
    ctx.fillStyle = ratio > 0.5 ? '#e67e22' : '#e74c3c';
    ctx.fillRect(bx, by, barW * ratio, barH);
    ctx.restore();
  }
}

/** 僚机造型：红色轻型战斗机 */
function drawWingmanBody(ctx: CanvasRenderingContext2D, half: number): void {
  ctx.fillStyle = '#c0392b';
  ctx.strokeStyle = '#ffd7d7';
  ctx.lineWidth = 1.5;

  ctx.beginPath();
  // 尖锐机头
  ctx.moveTo(half * 1.45, 0);
  // 右翼
  ctx.lineTo(half * 0.25, half * 0.35);
  ctx.lineTo(-half * 0.45, half * 1.1);
  ctx.lineTo(-half * 0.85, half * 0.85);
  // 右垂尾
  ctx.lineTo(-half * 1.0, half * 0.75);
  ctx.lineTo(-half * 1.35, half * 0.45);
  // 尾翼根部
  ctx.lineTo(-half * 1.2, 0);
  // 左垂尾
  ctx.lineTo(-half * 1.35, -half * 0.45);
  ctx.lineTo(-half * 1.0, -half * 0.75);
  // 左翼
  ctx.lineTo(-half * 0.85, -half * 0.85);
  ctx.lineTo(-half * 0.45, -half * 1.1);
  ctx.lineTo(half * 0.25, -half * 0.35);
  ctx.closePath();

  ctx.fill();
  ctx.stroke();

  // 座舱
  ctx.fillStyle = 'rgba(60, 10, 10, 0.85)';
  ctx.beginPath();
  ctx.ellipse(half * 0.35, 0, half * 0.35, half * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** 7-ZQ 造型：深紫色重型机 */
function drawBossBody(ctx: CanvasRenderingContext2D, half: number): void {
  // 机身
  ctx.fillStyle = '#6c3483';
  ctx.strokeStyle = '#e6d0f0';
  ctx.lineWidth = 2;

  ctx.beginPath();
  ctx.moveTo(half * 1.35, 0);
  // 右侧进气道（重型机的特征）
  ctx.lineTo(half * 0.55, half * 0.3);
  ctx.lineTo(half * 0.1, half * 0.42);
  // 右翼
  ctx.lineTo(-half * 0.5, half * 1.2);
  ctx.lineTo(-half * 0.95, half * 0.95);
  // 右垂尾（更大）
  ctx.lineTo(-half * 1.05, half * 0.95);
  ctx.lineTo(-half * 1.55, half * 0.6);
  ctx.lineTo(-half * 1.4, half * 0.28);
  // 尾翼根部
  ctx.lineTo(-half * 1.45, 0);
  // 左垂尾
  ctx.lineTo(-half * 1.4, -half * 0.28);
  ctx.lineTo(-half * 1.55, -half * 0.6);
  ctx.lineTo(-half * 1.05, -half * 0.95);
  // 左翼
  ctx.lineTo(-half * 0.95, -half * 0.95);
  ctx.lineTo(-half * 0.5, -half * 1.2);
  ctx.lineTo(half * 0.1, -half * 0.42);
  ctx.lineTo(half * 0.55, -half * 0.3);
  ctx.closePath();

  ctx.fill();
  ctx.stroke();

  // 进气道暗色块（Boss 的识别特征）
  ctx.fillStyle = 'rgba(30, 10, 45, 0.9)';
  ctx.fillRect(half * 0.05, -half * 0.4, half * 0.55, half * 0.22);
  ctx.fillRect(half * 0.05, half * 0.18, half * 0.55, half * 0.22);

  // 座舱
  ctx.fillStyle = 'rgba(40, 10, 60, 0.9)';
  ctx.beginPath();
  ctx.ellipse(half * 0.45, 0, half * 0.45, half * 0.26, 0, 0, Math.PI * 2);
  ctx.fill();

  // Boss 标记：机头前的小三角（醒目）
  ctx.fillStyle = '#ffd60a';
  ctx.beginPath();
  ctx.moveTo(half * 1.5, 0);
  ctx.lineTo(half * 1.15, -half * 0.18);
  ctx.lineTo(half * 1.15, half * 0.18);
  ctx.closePath();
  ctx.fill();
}

/**
 * 敌机开火时的枪口闪光。
 */
export function drawEnemyMuzzleFlash(
  ctx: CanvasRenderingContext2D,
  enemy: EnemyAircraft,
  flash: number,
): void {
  if (flash <= 0) return;

  const half = enemy.size / 2;
  const x = enemy.position.x + Math.cos(enemy.heading) * half * 1.45;
  const y = enemy.position.y + Math.sin(enemy.heading) * half * 1.45;

  ctx.save();
  ctx.globalAlpha = Math.min(1, flash * 6);
  ctx.fillStyle = '#ffd54f';
  ctx.beginPath();
  ctx.arc(x, y, 4 + flash * 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
