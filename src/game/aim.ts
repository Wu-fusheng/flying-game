import { CONFIG } from '../engine/config';
import { Vec2 } from '../engine/vec2';
import { computeLeadPoint } from './bullet';
import type { AimableTarget } from './targettype';

/**
 * 瞄准辅助绘制。
 *
 * 【行业标准的瞄准辅助层次】（参考 Ace Combat 等空战游戏）
 *
 *   1. 机头瞄准线：从机头延伸的虚线，指示枪口指向。
 *      —— 作用：让玩家知道子弹会往哪飞
 *
 *   2. 提前量圈（lead pipper）：画在"目标将要到达的位置"，
 *      而不是目标当前位置。这是打移动目标的关键。
 *      —— 作用：把"计算提前量"的脑力活交给游戏
 *
 *   3. 目标框：框住当前瞄准的目标，提示"可以开火了"
 *      —— 作用：确认目标选择
 *
 * 【重要：辅助不能无条件显示】
 * 提前量圈只在"准星确实指向某个目标"时才画。
 * 如果常显，玩家就不用瞄准了，辅助就变成了自动瞄准。
 * 玩家仍然需要主动把准星移到目标上。
 */
export interface AimAssistState {
  /** 玩家位置 */
  shooter: Vec2;
  /** 机头朝向 */
  heading: number;
  /** 准星的世界位置（鼠标位置） */
  reticle: Vec2;
  /** 当前瞄准的目标（没有则为 null） */
  target: AimableTarget | null;
  /** 提前量点（已计算） */
  leadPoint: Vec2 | null;
}

export function drawAimAssist(
  ctx: CanvasRenderingContext2D,
  state: AimAssistState,
): void {
  const { shooter, heading } = state;

  ctx.save();

  // ── 1. 机头瞄准线 ──
  // 从机头延伸的虚线，长度随速度变化（速度快则线长，暗示"打得远"）
  const lineLength = 220;
  const dirX = Math.cos(heading);
  const dirY = Math.sin(heading);

  ctx.strokeStyle = 'rgba(120, 220, 255, 0.35)';
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 8]);
  ctx.beginPath();
  ctx.moveTo(
    shooter.x + dirX * CONFIG.plane.size * 0.8,
    shooter.y + dirY * CONFIG.plane.size * 0.8,
  );
  ctx.lineTo(shooter.x + dirX * lineLength, shooter.y + dirY * lineLength);
  ctx.stroke();
  ctx.setLineDash([]);

  // ── 2. 提前量圈 ──
  if (state.target && state.leadPoint) {
    // 目标当前位置的标记（小叉）
    ctx.strokeStyle = 'rgba(255, 120, 120, 0.75)';
    ctx.lineWidth = 1.5;
    const t = state.target.position;
    const r = 9;
    ctx.beginPath();
    ctx.moveTo(t.x - r, t.y - r);
    ctx.lineTo(t.x + r, t.y + r);
    ctx.moveTo(t.x + r, t.y - r);
    ctx.lineTo(t.x - r, t.y + r);
    ctx.stroke();

    // 提前量圈（主瞄准指示）
    const lp = state.leadPoint;
    ctx.strokeStyle = 'rgba(255, 230, 100, 0.95)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(lp.x, lp.y, 11, 0, Math.PI * 2);
    ctx.stroke();

    // 圈心点
    ctx.fillStyle = 'rgba(255, 230, 100, 0.95)';
    ctx.beginPath();
    ctx.arc(lp.x, lp.y, 2, 0, Math.PI * 2);
    ctx.fill();

    // ── 3. 目标框 ──
    // 框住目标当前位置，四角标记
    const half = CONFIG.target.size * 0.9;
    ctx.strokeStyle = 'rgba(255, 90, 90, 0.9)';
    ctx.lineWidth = 2;
    const corner = 7;
    const corners: [number, number][] = [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ];
    for (const [sx, sy] of corners) {
      const px = t.x + sx * half;
      const py = t.y + sy * half;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px - sx * corner, py);
      ctx.moveTo(px, py);
      ctx.lineTo(px, py - sy * corner);
      ctx.stroke();
    }
  }

  ctx.restore();
}

/**
 * 计算瞄准辅助所需的数据。
 *
 * @param targets  所有候选目标
 * @param maxAngle 最大允许夹角（弧度）
 * @param maxRange 最大射程（像素）
 */
export function computeAimAssist(
  shooter: Vec2,
  heading: number,
  reticle: Vec2,
  targets: readonly AimableTarget[],
  maxAngle: number,
  maxRange: number,
  out: { target: AimAssistState['target']; leadPoint: Vec2 | null },
): void {
  out.target = null;
  out.leadPoint = null;

  // 用准星方向（而非机头方向）搜索目标 —— 玩家用鼠标瞄准，
  // 准星在哪就瞄哪
  const aimAngle = Math.atan2(reticle.y - shooter.y, reticle.x - shooter.x);

  let best: AimableTarget | null = null;
  let bestAngle = maxAngle;

  for (const t of targets) {
    if (t.hp <= 0) continue;
    const dx = t.position.x - shooter.x;
    const dy = t.position.y - shooter.y;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRange || dist < 1) continue;

    const angle = Math.atan2(dy, dx);
    const diff = Math.abs(Vec2.normalizeAngle(angle - aimAngle));
    if (diff < bestAngle) {
      bestAngle = diff;
      best = t;
    }
  }

  if (!best) return;

  out.target = best;
  out.leadPoint = computeLeadPoint(
    shooter,
    best.position,
    best.velocity,
    CONFIG.gun.bulletSpeed,
    new Vec2(),
  );
}

/**
 * 绘制子弹。
 *
 * 子弹画成细长的亮线（曳光弹风格），
 * 长度夸张一点是为了在高速运动时仍能看清弹道。
 */
export function drawBullets(
  ctx: CanvasRenderingContext2D,
  bullets: readonly {
    position: Vec2;
    heading: number;
    speed: number;
  }[],
): void {
  ctx.save();

  ctx.strokeStyle = 'rgba(255, 240, 150, 0.95)';
  ctx.lineWidth = CONFIG.gun.bulletWidth;
  ctx.lineCap = 'round';

  for (const b of bullets) {
    const len = CONFIG.gun.bulletLength;
    const dx = Math.cos(b.heading);
    const dy = Math.sin(b.heading);
    ctx.beginPath();
    ctx.moveTo(b.position.x, b.position.y);
    ctx.lineTo(b.position.x - dx * len, b.position.y - dy * len);
    ctx.stroke();
  }

  ctx.restore();
}
