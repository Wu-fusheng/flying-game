import { CONFIG } from '../engine/config';
import type { Camera } from './camera';
import type { World } from './world';

/**
 * 地面绘制：网格 + 地形。
 *
 * 绘制顺序：网格 → 地形 → （上层 UI 在别处画）
 */
export function drawGround(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  world: World,
  viewWidth: number,
  viewHeight: number,
): void {
  const centerX = camera.position.x;
  const centerY = camera.position.y;

  // 草地底色
  ctx.fillStyle = '#2d4a3e';
  ctx.fillRect(0, 0, viewWidth, viewHeight);

  ctx.save();
  camera.applyTo(ctx);

  // ── 网格线 ──
  // 网格间距固定在世界坐标里，所以飞机移动时网格会平滑地滑动，
  // 玩家能通过网格的移动感受到自己的速度，这是重要的速度反馈。
  const spacing = CONFIG.world.gridSpacing;
  const halfW = viewWidth / 2;
  const halfH = viewHeight / 2;

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
  ctx.lineWidth = 1;
  ctx.beginPath();

  // 只画视口内的线，避免遍历整个无限世界
  const startX = Math.floor((centerX - halfW) / spacing) * spacing;
  const endX = centerX + halfW;
  for (let x = startX; x <= endX; x += spacing) {
    ctx.moveTo(x, centerY - halfH);
    ctx.lineTo(x, centerY + halfH);
  }

  const startY = Math.floor((centerY - halfH) / spacing) * spacing;
  const endY = centerY + halfH;
  for (let y = startY; y <= endY; y += spacing) {
    ctx.moveTo(centerX - halfW, y);
    ctx.lineTo(centerX + halfW, y);
  }

  ctx.stroke();

  // ── 地形要素 ──
  const features = world.visibleFeatures(centerX, centerY, camera.viewRadius);
  for (const { x, y, feature } of features) {
    switch (feature.type) {
      case 'mountain':
        drawMountain(ctx, x, y, feature.size, feature.seed);
        break;
      case 'lake':
        drawLake(ctx, x, y, feature.size);
        break;
      case 'forest':
        drawForest(ctx, x, y, feature.size, feature.seed);
        break;
      case 'town':
        drawTown(ctx, x, y, feature.size, feature.seed);
        break;
    }
  }

  ctx.restore();
}

/** 山：深色多边形，带一点高光 */
function drawMountain(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  seed: number,
): void {
  const points = 5 + (seed % 3);
  ctx.beginPath();
  for (let i = 0; i <= points; i++) {
    const angle = (i / points) * Math.PI * 2;
    // 每个顶点的半径有随机变化，看起来更自然
    const jitter = 0.75 + ((seed >> i) & 7) / 20;
    const r = size * jitter;
    const px = x + Math.cos(angle) * r;
    const py = y + Math.sin(angle) * r * 0.8;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = '#4a5568';
  ctx.fill();
  ctx.strokeStyle = '#5f6b7d';
  ctx.lineWidth = 2;
  ctx.stroke();
}

/** 湖：蓝色椭圆 */
function drawLake(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
): void {
  ctx.beginPath();
  ctx.ellipse(x, y, size, size * 0.7, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#2b6ca3';
  ctx.fill();
  ctx.strokeStyle = '#3d8bc7';
  ctx.lineWidth = 2;
  ctx.stroke();
}

/** 森林：一组小圆点代表树 */
function drawForest(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  seed: number,
): void {
  const trees = 6 + (seed % 5);
  ctx.fillStyle = '#1f4033';
  for (let i = 0; i < trees; i++) {
    // 用种子做伪随机偏移，保证同一森林每次长得一样
    const a = ((seed >> (i % 8)) & 15) / 15;
    const b = ((seed >> ((i + 3) % 8)) & 15) / 15;
    const tx = x + (a - 0.5) * size * 1.8;
    const ty = y + (b - 0.5) * size * 1.8;
    ctx.beginPath();
    ctx.arc(tx, ty, size * 0.16, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** 城镇：一组小方块代表建筑 */
function drawTown(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  seed: number,
): void {
  const buildings = 5 + (seed % 4);
  for (let i = 0; i < buildings; i++) {
    const a = ((seed >> (i % 8)) & 15) / 15;
    const b = ((seed >> ((i + 5) % 8)) & 15) / 15;
    const bx = x + (a - 0.5) * size * 1.6;
    const by = y + (b - 0.5) * size * 1.6;
    const bw = size * 0.2;
    const bh = size * 0.14;
    ctx.fillStyle = '#6b7280';
    ctx.fillRect(bx - bw / 2, by - bh / 2, bw, bh);
  }
}
