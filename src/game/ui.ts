/**
 * UI 绘制工具。
 *
 * 【UI 与游戏世界的关系】
 * UI 不属于游戏世界 —— 它永远固定在屏幕上，不随摄像机移动。
 * 所以 UI 绘制时**不能**套用摄像机的世界坐标变换。
 */

/** 仪表盘基础绘制：圆形表盘 + 刻度 + 指针 */
export function drawGauge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  options: {
    /** 当前值 0~1 */
    value: number;
    /** 起始角度（弧度）。-Math.PI/2 是正上方 */
    startAngle?: number;
    /** 扫过的角度 */
    sweep?: number;
    /** 危险区起始比例 0~1，超出部分画红色 */
    dangerFrom?: number;
    /** 表盘底色 */
    background?: string;
    /** 正常刻度颜色 */
    tickColor?: string;
    /** 数值条颜色 */
    valueColor?: string;
    /** 中心文字 */
    label?: string;
    /**
     * 标签画在表盘外侧（正上方）。
     * 小尺寸表盘里塞不下"标签+数值"两行字，
     * 把标签移到表外才能避免重叠。
     */
    externalLabel?: string;
    /** 数值文字 */
    valueText?: string;
    /** 小数位数 */
    decimals?: number;
    /** 倒计时类表盘：显示剩余量而非已用量 */
    inverse?: boolean;
  },
): void {
  const {
    value,
    startAngle = -Math.PI * 0.75,
    sweep = Math.PI * 1.5,
    dangerFrom,
    background = 'rgba(10, 18, 26, 0.72)',
    tickColor = 'rgba(255, 255, 255, 0.55)',
    valueColor = '#4fc3f7',
    label,
    externalLabel,
    valueText,
    decimals = 0,
    inverse = false,
  } = options;

  const clamped = Math.max(0, Math.min(1, value));

  ctx.save();

  // 表盘底
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = background;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // 危险区弧线
  if (dangerFrom !== undefined && dangerFrom < 1) {
    ctx.beginPath();
    const a0 = startAngle + sweep * dangerFrom;
    ctx.arc(cx, cy, radius - 5, a0, startAngle + sweep);
    ctx.strokeStyle = 'rgba(231, 76, 60, 0.75)';
    ctx.lineWidth = 4;
    ctx.stroke();
  }

  // 刻度
  ctx.strokeStyle = tickColor;
  ctx.lineWidth = 1;
  for (let i = 0; i <= 10; i++) {
    const a = startAngle + (sweep * i) / 10;
    const r1 = radius - 8;
    const r2 = radius - (i % 5 === 0 ? 14 : 11);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
    ctx.stroke();
  }

  // 数值弧
  const shown = inverse ? 1 - clamped : clamped;
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 5, startAngle, startAngle + sweep * shown);
  ctx.strokeStyle = valueColor;
  ctx.lineWidth = 4;
  ctx.stroke();

  // 指针
  const ptrAngle = startAngle + sweep * shown;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(
    cx + Math.cos(ptrAngle) * (radius - 12),
    cy + Math.sin(ptrAngle) * (radius - 12),
  );
  ctx.strokeStyle = valueColor;
  ctx.lineWidth = 2;
  ctx.stroke();

  // 中心点
  ctx.beginPath();
  ctx.arc(cx, cy, 3, 0, Math.PI * 2);
  ctx.fillStyle = valueColor;
  ctx.fill();

  // 标签
  if (label) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.font = '11px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, cy + radius * 0.45);
  }

  // 表盘外侧的标签（正上方）
  if (externalLabel) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.font = '11px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(externalLabel, cx, cy - radius - 5);
  }

  // 数值
  if (valueText !== undefined) {
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 15px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(valueText, cx, cy - radius * 0.28);
  }

  ctx.restore();
}

/** 水平条形仪表（用于体力、弹药等） */
export function drawBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  options: {
    value: number;
    color?: string;
    background?: string;
    label?: string;
    valueText?: string;
    /** 从右往左填充 */
    reverse?: boolean;
  },
): void {
  const {
    value,
    color = '#4fc3f7',
    background = 'rgba(10, 18, 26, 0.72)',
    label,
    valueText,
    reverse = false,
  } = options;

  const clamped = Math.max(0, Math.min(1, value));

  ctx.save();

  // 底
  ctx.fillStyle = background;
  ctx.fillRect(x, y, width, height);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, width, height);

  // 填充
  ctx.fillStyle = color;
  const fw = width * clamped;
  if (reverse) ctx.fillRect(x + width - fw, y, fw, height);
  else ctx.fillRect(x, y, fw, height);

  // 标签
  if (label) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.font = '11px "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + 6, y + height / 2);
  }

  // 数值
  if (valueText !== undefined) {
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 12px "Segoe UI", sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(valueText, x + width - 6, y + height / 2);
  }

  ctx.restore();
}

/**
 * 体力过低的暗角（vignette）警告。
 *
 * 【为什么用暗角而不是闪红】
 * 行业做法（如 Capcom 的格斗游戏、很多飞行模拟）用的是"画面边缘逐渐变暗"：
 *   - 不遮挡画面中央的信息（你要看的地方）
 *   - 不会像闪红那样让人 panic
 *   - 强度可以连续变化，玩家能感知"还剩多少"
 *
 * 实现：径向渐变，中间透明，边缘黑色，边缘浓度随体力降低而增加。
 */
export function drawVignette(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  intensity: number,
): void {
  if (intensity <= 0) return;

  const clamped = Math.max(0, Math.min(1, intensity));
  const radius = Math.hypot(width, height) / 2;

  const grad = ctx.createRadialGradient(
    width / 2,
    height / 2,
    radius * 0.28, // 内圈：完全透明
    width / 2,
    height / 2,
    radius * 0.92, // 外圈：全黑
  );

  grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  grad.addColorStop(0.55, `rgba(0, 0, 0, ${clamped * 0.25})`);
  grad.addColorStop(1, `rgba(0, 0, 0, ${clamped * 0.92})`);

  ctx.save();
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

/** 屏幕边缘泛红（受到致命伤害时的补充提示） */
export function drawDamageFlash(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  intensity: number,
): void {
  if (intensity <= 0) return;
  const clamped = Math.max(0, Math.min(1, intensity));
  const radius = Math.hypot(width, height) / 2;

  const grad = ctx.createRadialGradient(
    width / 2,
    height / 2,
    radius * 0.35,
    width / 2,
    height / 2,
    radius,
  );
  grad.addColorStop(0, 'rgba(180, 0, 0, 0)');
  grad.addColorStop(1, `rgba(200, 20, 20, ${clamped * 0.7})`);

  ctx.save();
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

/** 居中文字提示（教程、警告） */
export function drawCenterText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  options: {
    font?: string;
    color?: string;
    align?: CanvasTextAlign;
    background?: boolean;
  } = {},
): void {
  const {
    font = 'bold 22px "Segoe UI", sans-serif',
    color = '#ffffff',
    align = 'center',
    background = false,
  } = options;

  ctx.save();
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';

  if (background) {
    const metrics = ctx.measureText(text);
    const w = metrics.width + 40;
    const h = 40;
    const bx = align === 'center' ? x - w / 2 : x - 20;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(bx, y - h / 2, w, h);
  }

  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}
