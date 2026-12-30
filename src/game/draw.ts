import { CONFIG } from '../engine/config';
import type { PlaneState } from '../engine/physics';

/**
 * 飞机绘制（纯几何矢量风）。
 *
 * 【为什么用多边形而不是贴图】
 * 1. 零素材文件，首屏加载快
 * 2. 机体颜色、尺寸可以随状态实时改变（受损变红、过载变橙）
 * 3. 缩放不失真，分辨率适配天然 OK
 *
 * 造型参考真实飞机俯视：机头尖锐、机身细长、机翼后掠。
 * 玩家需要一眼看出"机头朝哪"，这是操控的前提。
 */
export function drawPlane(
  ctx: CanvasRenderingContext2D,
  state: PlaneState,
  options: { damaged?: boolean; overload?: boolean } = {},
): void {
  const s = CONFIG.plane.size;
  const half = s / 2;

  ctx.save();
  ctx.translate(state.position.x, state.position.y);
  ctx.rotate(state.heading); // 让造型跟着机头朝向转

  // 机体主色：过载时偏橙，受损时偏红
  let body = '#3b7dd8';
  if (options.damaged) body = '#c0392b';
  else if (options.overload) body = '#e67e22';

  ctx.fillStyle = body;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;

  // 机身 + 机翼，用一个复合路径一次描出
  ctx.beginPath();
  // 机头（朝 +x 方向）
  ctx.moveTo(half * 1.6, 0);
  // 右翼根
  ctx.lineTo(half * 0.2, half * 0.22);
  // 右翼尖
  ctx.lineTo(-half * 0.5, half * 1.15);
  // 右翼后缘
  ctx.lineTo(-half * 0.85, half * 0.9);
  // 机身右后
  ctx.lineTo(-half * 0.95, half * 0.28);
  // 尾翼右
  ctx.lineTo(-half * 1.5, half * 0.42);
  // 尾翼左
  ctx.lineTo(-half * 1.5, -half * 0.42);
  // 机身左后
  ctx.lineTo(-half * 0.95, -half * 0.28);
  // 左翼后缘
  ctx.lineTo(-half * 0.85, -half * 0.9);
  // 左翼尖
  ctx.lineTo(-half * 0.5, -half * 1.15);
  // 左翼根
  ctx.lineTo(half * 0.2, -half * 0.22);
  ctx.closePath();

  ctx.fill();
  ctx.stroke();

  // 座舱盖：一个深色小椭圆，标示机头朝向
  ctx.fillStyle = 'rgba(20, 40, 80, 0.85)';
  ctx.beginPath();
  ctx.ellipse(half * 0.35, 0, half * 0.4, half * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * 靶机绘制。
 *
 * 造型和玩家飞机区分开：敌机是红色的、形状更方正，
 * 一眼能看出"这是敌人"。
 */
export function drawTarget(
  ctx: CanvasRenderingContext2D,
  target: {
    position: { x: number; y: number };
    heading: number;
    hp: number;
    destroyed: boolean;
    fade: number;
  },
  maxHp: number,
): void {
  const s = CONFIG.target.size;
  const half = s / 2;

  ctx.save();
  ctx.translate(target.position.x, target.position.y);

  // 被击毁后淡出并放大（爆炸扩散感）
  if (target.destroyed) {
    const t = target.fade;
    ctx.globalAlpha = 1 - t;
    ctx.scale(1 + t * 1.5, 1 + t * 1.5);
  }

  ctx.rotate(target.heading);

  // 敌机本体
  ctx.fillStyle = '#c0392b';
  ctx.strokeStyle = '#ffd7d7';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  // 机头（略钝，区别于玩家机的尖锐机头）
  ctx.moveTo(half * 1.2, 0);
  ctx.lineTo(half * 0.3, half * 0.5);
  ctx.lineTo(-half * 0.9, half * 0.5);
  ctx.lineTo(-half * 0.9, -half * 0.5);
  ctx.lineTo(half * 0.3, -half * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 座舱
  ctx.fillStyle = 'rgba(60, 10, 10, 0.85)';
  ctx.beginPath();
  ctx.ellipse(half * 0.3, 0, half * 0.3, half * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // 血条（未被击毁且受损时显示）
  if (!target.destroyed && target.hp < maxHp) {
    const ratio = Math.max(0, target.hp / maxHp);
    const barW = 26;
    const barH = 3;
    const bx = target.position.x - barW / 2;
    const by = target.position.y - half - 9;

    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(bx, by, barW, barH);
    ctx.fillStyle = ratio > 0.5 ? '#e67e22' : '#e74c3c';
    ctx.fillRect(bx, by, barW * ratio, barH);
    ctx.restore();
  }
}
