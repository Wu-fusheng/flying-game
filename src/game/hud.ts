import { CONFIG } from '../engine/config';
import type { GForceInfo, StaminaState } from '../engine/stamina';
import { drawBar, drawCenterText, drawGauge, drawVignette } from './ui';

/**
 * HUD（抬头显示器）绘制。
 *
 * 【布局考虑】
 * 雷达要求在左下角，所以速度表和节流阀表放在它上方。
 * 右侧留给体力和 G 值 —— 右手区域放"自身状态"，
 * 左侧放"外部环境信息"（雷达），符合空战 HUD 的信息分区习惯。
 *
 * 中心区域保持干净，因为那是玩家真正要看的战场。
 */
export interface HudState {
  /** 速度 px/s */
  speed: number;
  /** 机头朝向（弧度），罗盘要用 */
  heading: number;
  /** 节流阀 0~1.1 */
  throttle: number;
  /** 过载信息 */
  gForce: GForceInfo;
  /** 体力 */
  stamina: StaminaState;
  /** 机枪弹药 */
  ammo: number;
  /** 导弹弹药 */
  missiles: number;
  /** 飞机是否可控 */
  controllable: boolean;
}

export function drawHud(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: HudState,
): void {
  const { plane, gun, missile, gForce } = CONFIG;

  // ─────────────────────────────────────────────
  // 右侧仪表区布局
  //
  // 所有坐标都从右下角往回算，这样换任何视口尺寸都不会互相重叠。
  // 参考真实战机 HUD 的分区：
  //   上方 = 速度（大表，最重要）
  //   中间 = 节流阀 + 过载 G
  //   下方 = 体力 + 弹药
  // ─────────────────────────────────────────────
  const right = width - 20; // 右边界
  const gaugeR = 44; // 速度表半径
  const smallR = 36; // 小表半径

  // ── 底部预留一行给弹药计数，避免被挤出屏幕 ──
  const ammoRowY = height - 16;

  // 速度表：右侧仪表区顶部
  const speedX = right - gaugeR;
  const speedY = height - gaugeR - 196;

  // 速度表：值域 0~终端速度
  drawGauge(ctx, speedX, speedY, gaugeR, {
    value: state.speed / (plane.maxThrust / plane.dragCoefficient),
    valueText: `${Math.round(state.speed)}`,
    valueColor: '#4fc3f7',
    externalLabel: '速度',
  });

  // 节流阀表：速度表左侧，纵向对齐
  const thrX = speedX - gaugeR * 2 - 20;
  const thrY = speedY;
  drawGauge(ctx, thrX, thrY, smallR, {
    value: state.throttle / 1.1,
    // 超过 100% 的部分算危险区（红色）
    dangerFrom: 1 / 1.1,
    valueText: `${Math.round(state.throttle * 100)}%`,
    valueColor: state.throttle > 1.0 ? '#e67e22' : '#81c784',
    // 标签放表外侧 —— 小圆里塞不下标签+数值
    externalLabel: '节流阀',
  });

  // G 值表：速度表下方
  // 满速满舵约 6.3G，所以量程取 7G
  const gMax = 7;
  const gRatio = Math.min(1, state.gForce.g / gMax);
  const gX = speedX;
  const gY = speedY + gaugeR + smallR + 20;
  drawGauge(ctx, gX, gY, smallR, {
    value: gRatio,
    dangerFrom: gForce.threshold / gMax,
    valueText: `${state.gForce.g.toFixed(1)}`,
    valueColor: state.gForce.overThreshold ? '#e74c3c' : '#f1c40f',
    externalLabel: 'G',
  });

  // 体力条：G 表左侧，与 G 表纵向对齐
  const barW = 128;
  const barH = 15;
  const barX = gX - smallR - 16 - barW;
  const barY = gY - barH / 2;

  // 体力条：低体力时变红
  const staminaRatio = state.stamina.value;
  drawBar(ctx, barX, barY, barW, barH, {
    value: staminaRatio,
    color:
      staminaRatio < gForce.vignetteStart
        ? '#e74c3c'
        : staminaRatio < 0.6
          ? '#f39c12'
          : '#81c784',
    label: '体力',
    valueText: `${Math.round(staminaRatio * 100)}%`,
  });

  // 弹药计数：底部一行，机枪在右、导弹在左
  drawAmmoCount(ctx, right, ammoRowY, state.ammo, '机枪');
  drawAmmoCount(ctx, right - 108, ammoRowY, state.missiles, '导弹');

  // ── 顶部：航向罗盘条 ──
  drawHeadingStrip(ctx, width, height, state.heading);

  // ── 失控时的警告文字 ──
  if (!state.controllable) {
    drawCenterText(ctx, '体力耗尽 · 失去控制', width / 2, height / 2 - 90, {
      font: 'bold 26px "Segoe UI", sans-serif',
      color: '#ff5555',
    });
  }
}

/**
 * 弹药计数（底部一行）。
 *
 * 横排布局：标签在左、数字在右，省垂直空间，
 * 这样两个计数能并排放进同一行而不会互相挤压。
 */
function drawAmmoCount(
  ctx: CanvasRenderingContext2D,
  rightX: number,
  y: number,
  current: number,
  label: string,
): void {
  ctx.save();
  ctx.textBaseline = 'middle';

  // 标签
  ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.font = '11px "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, rightX - 96, y);

  // 数字
  ctx.fillStyle = current > 0 ? '#ffffff' : '#e74c3c';
  ctx.font = 'bold 17px "Segoe UI", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`${current}`, rightX, y);

  ctx.restore();
}

/**
 * 顶部航向条（罗盘）。
 *
 * 【罗盘怎么读】
 * 中间的刻度永远代表"飞机当前朝向"，读数就是当前航向的方位角。
 * 往左右两侧展开，显示当前朝向前后各 45° 的方位刻度。
 *
 * 例如飞机朝北（0°）：中间显示 00，左边 315（西北），右边 045（东北）。
 * 飞机朝东（90°）：中间显示 09，左边 045，右边 135。
 *
 * 方位角换算：屏幕 x 轴向右 = 0°，向下为正（因为 y 轴向下）。
 *   屏幕右 = 090（东），屏幕下 = 180（南），屏幕左 = 270（西）
 */
function drawHeadingStrip(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  heading: number,
): void {
  const stripW = 320;
  const stripH = 24;
  const x = width / 2 - stripW / 2;
  const y = 12;

  // 当前航向的方位角（0~360）
  const currentDeg = ((((heading * 180) / Math.PI) % 360) + 360) % 360;

  // 罗盘显示范围：当前朝向 ±45°
  const visibleSpan = 90; // 度
  const degPerPixel = visibleSpan / stripW;

  ctx.save();

  // 背板
  ctx.fillStyle = 'rgba(10, 18, 26, 0.62)';
  ctx.fillRect(x, y, stripW, stripH);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, stripW, stripH);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // 每 15° 一个刻度
  const firstDeg = Math.ceil((currentDeg - visibleSpan / 2) / 15) * 15;
  for (let deg = firstDeg; deg <= currentDeg + visibleSpan / 2; deg += 15) {
    // 相对当前朝向的偏移（度）
    const offset = deg - currentDeg;
    const px = width / 2 + offset / degPerPixel;
    if (px < x || px > x + stripW) continue;

    const abs = ((deg % 360) + 360) % 360;
    // 每 45° 是主要刻度（N/NE/E/SE...）
    const isMajor = abs % 45 === 0;

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px, y + stripH);
    ctx.lineTo(px, y + stripH - (isMajor ? 10 : 5));
    ctx.stroke();

    if (isMajor) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
      ctx.font = '10px "Segoe UI", sans-serif';
      // 用两位数字显示十位（00/09/18/27/36），这是真实 HDI 的做法
      ctx.fillText(String(abs / 10).padStart(2, '0'), px, y + 9);
    }
  }

  // 中央指针（三角形，指向当前朝向）
  ctx.fillStyle = '#4fc3f7';
  ctx.beginPath();
  ctx.moveTo(width / 2, y + stripH + 7);
  ctx.lineTo(width / 2 - 6, y + stripH + 1);
  ctx.lineTo(width / 2 + 6, y + stripH + 1);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}
