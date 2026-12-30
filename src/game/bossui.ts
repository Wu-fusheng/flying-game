import { CONFIG } from '../engine/config';
import type { AimableTarget } from './targettype';
import type { LevelProgress } from './level1';
import { BOSS_FACE_DATA_URI } from './bossface';

/**
 * 7-ZQ 的 Boss 标识（头像 + 血条）。
 *
 * 【为什么用头像】
 * 玩家在混战中要能瞬间分辨"哪个是 Boss"。
 * 文字标签需要阅读，头像不需要 —— 这是 Boss 血条的标准做法。
 */
export class BossIndicator {
  private image: HTMLImageElement | null = null;
  private loaded = false;

  /**
   * 头像用**构建期内联的 data URI**，不是运行时加载的图片文件。
   *
   * 【为什么】
   *   单文件版（npm run build:single）用 file:// 打开时，
   *   任何外部图片引用都会失败：
   *     - 绝对路径 '/zq-face.png' → 解析到磁盘根目录，404
   *     - 相对路径 './zq-face.png' → 单文件里根本没有这个文件
   *   内联成 data URI 后，两种构建方式都零外部请求。
   *
   *   常量由 scripts/gen-face-asset.mjs 从 public/zq-face.png 生成。
   */
  constructor(imageUrl = BOSS_FACE_DATA_URI) {
    this.image = new Image();
    this.image.onload = () => {
      this.loaded = true;
    };
    // 加载失败也要能显示占位符，不抛异常
    this.image.onerror = () => {
      this.loaded = false;
    };
    this.image.src = imageUrl;
  }

  /** 图片是否已就绪 */
  get ready(): boolean {
    return this.loaded;
  }

  /**
   * 绘制左上角的 Boss 标识。
   *
   * @param bossAlive 7-ZQ 是否存活（存活才显示）
   */
  draw(
    ctx: CanvasRenderingContext2D,
    bossAlive: boolean,
    progress: LevelProgress,
  ): void {
    if (!bossAlive) return;

    const size = 62;
    const x = 20;
    const y = 20;
    const cx = x + size / 2;
    const cy = y + size / 2;

    ctx.save();

    // ── 头像底衬 ──
    // 红色光晕，让 Boss 标识在画面里更醒目
    const glow = ctx.createRadialGradient(
      cx,
      cy,
      size * 0.3,
      cx,
      cy,
      size * 0.85,
    );
    glow.addColorStop(0, 'rgba(224, 86, 253, 0.35)');
    glow.addColorStop(1, 'rgba(224, 86, 253, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.85, 0, Math.PI * 2);
    ctx.fill();

    // 圆形裁剪区
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, size / 2, 0, Math.PI * 2);
    ctx.clip();

    if (this.loaded && this.image) {
      // 绘制头像（覆盖整个圆形）
      ctx.drawImage(this.image, x, y, size, size);
    } else {
      // 加载中/失败：画占位符（不阻塞游戏）
      ctx.fillStyle = '#3a2a45';
      ctx.fillRect(x, y, size, size);
      ctx.fillStyle = 'rgba(224, 86, 253, 0.9)';
      ctx.font = 'bold 26px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('7', cx, cy);
    }
    ctx.restore();

    // 圆形描边
    ctx.strokeStyle = '#e056fd';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, size / 2, 0, Math.PI * 2);
    ctx.stroke();

    // ── 名称 ──
    ctx.fillStyle = '#e056fd';
    ctx.font = 'bold 12px "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('7-ZQ', x + size + 10, y + 2);

    // ── 血条 ──
    const barX = x + size + 10;
    const barY = y + 20;
    const barW = 130;
    const barH = 10;

    ctx.fillStyle = 'rgba(10, 18, 26, 0.85)';
    ctx.fillRect(barX, barY, barW, barH);
    ctx.strokeStyle = 'rgba(224, 86, 253, 0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(barX, barY, barW, barH);

    // 血量（低于 30% 变红，提示快打死了）
    const ratio = Math.max(0, Math.min(1, progress.bossHpRatio));
    ctx.fillStyle = ratio > 0.3 ? '#e056fd' : '#ff4d4d';
    ctx.fillRect(barX, barY, barW * ratio, barH);

    // 血量数字
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.font = '11px "Segoe UI", sans-serif';
    ctx.fillText(`${Math.round(ratio * 100)}%`, barX, barY + barH + 4);

    ctx.restore();
  }
}

/**
 * 屏幕边缘的敌机方向指示器。
 *
 * 【为什么需要】
 * 遭遇战开始时敌机在 1400px 外，屏幕上完全看不到。
 * 玩家只能靠雷达，但雷达范围只有 1400px，再远就完全失去方向感。
 * 边缘箭头告诉玩家"敌人在那边"，是空战游戏的标准做法。
 */
export function drawEnemyDirectionIndicators(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  playerPosition: { x: number; y: number },
  enemies: readonly AimableTarget[],
): void {
  // 只显示在"离玩家很近"的敌机方向（远的靠雷达）
  const maxDist = CONFIG.radar.range * 1.6;
  // 指示器距离屏幕边缘的内缩量
  const margin = 46;

  for (const e of enemies) {
    if (e.hp <= 0) continue;

    const dx = e.position.x - playerPosition.x;
    const dy = e.position.y - playerPosition.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1) continue;

    // 敌机在屏幕内就不需要指示器
    const halfW = width / 2 - margin;
    const halfH = height / 2 - margin;
    const screenX = (dx / dist) * halfW;
    const screenY = (dy / dist) * halfH;
    const onScreen = Math.abs(dx) < halfW && Math.abs(dy) < halfH;
    if (onScreen) continue;

    // 把方向投影到屏幕边缘的椭圆上
    const angle = Math.atan2(dy, dx);
    const ex = Math.cos(angle) * halfW;
    const ey = Math.sin(angle) * halfH;
    const px = width / 2 + ex;
    const py = height / 2 + ey;

    // Boss 用紫色，普通敌机用红色
    const isBoss = e.isBoss === true;
    const color = isBoss ? '#e056fd' : 'rgba(255, 90, 90, 0.85)';
    const size = isBoss ? 11 : 8;

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle);

    // 三角形箭头，指向敌机方向
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(size, 0);
    ctx.lineTo(-size * 0.7, size * 0.75);
    ctx.lineTo(-size * 0.3, 0);
    ctx.lineTo(-size * 0.7, -size * 0.75);
    ctx.closePath();
    ctx.fill();

    ctx.restore();

    // Boss 额外画个圆环强调
    if (isBoss) {
      ctx.save();
      ctx.strokeStyle = 'rgba(224, 86, 253, 0.6)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px, py, 17, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }
}
