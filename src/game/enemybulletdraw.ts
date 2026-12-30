import { CONFIG } from '../engine/config';
import type { EnemyBullet, EnemyMissile } from './enemyweapons';
import type { PlayerHealth } from './health';

/**
 * 敌机弹丸绘制。
 *
 * 【与玩家子弹的视觉区分】
 * 玩家子弹：暖黄色曳光弹（细长亮线）
 * 敌机子弹：橙红色（颜色上就让人警觉"那是打我的"）
 */
export function drawEnemyBullets(
  ctx: CanvasRenderingContext2D,
  bullets: readonly EnemyBullet[],
): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 130, 80, 0.95)';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';

  for (const b of bullets) {
    const len = 9;
    const dx = Math.cos(b.heading);
    const dy = Math.sin(b.heading);
    ctx.beginPath();
    ctx.moveTo(b.position.x, b.position.y);
    ctx.lineTo(b.position.x - dx * len, b.position.y - dy * len);
    ctx.stroke();
  }

  ctx.restore();
}

/** 敌机导弹与尾迹 */
export function drawEnemyMissiles(
  ctx: CanvasRenderingContext2D,
  missiles: readonly EnemyMissile[],
): void {
  ctx.save();

  for (const m of missiles) {
    // 尾迹
    if (m.trail.length > 1) {
      ctx.strokeStyle = 'rgba(255, 180, 120, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(m.trail[0].x, m.trail[0].y);
      for (let i = 1; i < m.trail.length; i++) {
        ctx.lineTo(m.trail[i].x, m.trail[i].y);
      }
      ctx.lineTo(m.position.x, m.position.y);
      ctx.stroke();
    }

    // 弹体（与玩家导弹区分：橙红色）
    ctx.save();
    ctx.translate(m.position.x, m.position.y);
    ctx.rotate(m.heading);
    ctx.fillStyle = '#ff7043';
    ctx.strokeStyle = '#ffd0b0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(-6, 3);
    ctx.lineTo(-6, -3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

/**
 * 玩家生命值条。
 *
 * 放在屏幕顶部居中 —— 视线最容易落到的位置之一，
 * 而且不与右下角的速度/节流阀/G 表/体力条抢位置。
 */
export function drawPlayerHealth(
  ctx: CanvasRenderingContext2D,
  width: number,
  health: PlayerHealth,
): void {
  const barW = 220;
  const barH = 12;
  const x = width / 2 - barW / 2;
  const y = 44;

  ctx.save();

  // 背板
  ctx.fillStyle = 'rgba(10, 18, 26, 0.75)';
  ctx.fillRect(x, y, barW, barH);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, barW, barH);

  // 血量
  const ratio = Math.max(0, health.hp / health.maxHp);
  ctx.fillStyle =
    ratio > 0.5 ? '#4caf50' : ratio > 0.25 ? '#ff9800' : '#f44336';
  ctx.fillRect(x, y, barW * ratio, barH);

  // 无敌时闪烁边框，提示"现在打不死我"
  if (health.invincibility > 0 && Math.sin(health.invincibility * 30) > 0) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x - 1, y - 1, barW + 2, barH + 2);
  }

  // 文字
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(
    `机体 ${Math.round(health.hp)} / ${health.maxHp}`,
    width / 2,
    y - 4,
  );

  ctx.restore();
}

/**
 * 受击提示：屏幕边缘泛红 + 短暂提示文字。
 */
export function drawPlayerDamageFeedback(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  health: PlayerHealth,
): void {
  if (health.damageFlash <= 0) return;

  const radius = Math.hypot(width, height) / 2;
  const grad = ctx.createRadialGradient(
    width / 2,
    height / 2,
    radius * 0.3,
    width / 2,
    height / 2,
    radius,
  );
  grad.addColorStop(0, 'rgba(190, 0, 0, 0)');
  grad.addColorStop(1, `rgba(210, 20, 20, ${health.damageFlash * 0.72})`);

  ctx.save();
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

/** 玩家无敌时的视觉提示（机体闪烁） */
export function isPlayerFlashing(health: PlayerHealth): boolean {
  return health.invincibility > 0 && Math.sin(health.invincibility * 30) > 0;
}

/** 敌机机炮射速参考（供 UI 显示） */
export const ENEMY_GUN_INFO = {
  bulletSpeed: CONFIG.gun.bulletSpeed * 0.72,
};
