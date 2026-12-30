/**
 * 画布：2D 游戏的"纸"。
 *
 * 和 3D 引擎不同，Canvas 2D 不会记住你画过什么。
 * 每一帧都必须：清空 → 重新画一遍所有东西。
 * 这是 2D 游戏写法的核心，务必记住。
 *
 * 坐标约定：左上角是原点 (0,0)，x 向右，y 向下。
 * 注意 y 向下 —— 和数学课的坐标系相反，是最常见的踩坑点。
 */

/** 画布尺寸（逻辑像素） */
export interface Size {
  width: number;
  height: number;
}

/**
 * 创建画布并处理高分屏。
 *
 * 为什么要管 devicePixelRatio？
 *   普通屏 1 个 CSS 像素 = 1 个物理像素。但 2 倍屏上 1 个 CSS 像素
 *   对应 2×2 个物理像素。如果按 CSS 尺寸直接画，图形会被放大显示，
 *   变得模糊发虚。正确做法是把画布的实际像素数放大 devicePixelRatio 倍，
 *   再用 scale() 把坐标系缩回去 —— 这样画出来的线就是清晰的。
 */
export function setupCanvas(canvas: HTMLCanvasElement): {
  ctx: CanvasRenderingContext2D;
  size: Size;
  dispose: () => void;
} {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('[Flying] 无法获取 2D 绘图上下文');
  }

  const size: Size = { width: 0, height: 0 };

  const applySize = (): void => {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return; // 元素被隐藏时跳过

    const dpr = Math.min(window.devicePixelRatio || 1, 2); // 上限 2，防止性能问题

    // 实际像素数放大 dpr 倍
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    // 坐标系缩放回去，之后所有绘制代码仍然用 CSS 像素单位
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    size.width = width;
    size.height = height;
  };

  applySize();

  // 用 ResizeObserver 而不是 window.resize：能监听到父容器变化，更准确
  const observer = new ResizeObserver(applySize);
  observer.observe(canvas);

  return {
    ctx,
    size,
    dispose: () => observer.disconnect(),
  };
}
