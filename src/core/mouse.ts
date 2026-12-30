import { Vec2 } from '../engine/vec2';

/**
 * 鼠标状态。
 *
 * 【为什么鼠标位置要用 clientX 而不是 pageX】
 * clientX 是相对**视口**的坐标，正是画布坐标系需要的。
 * pageX 相对整个文档，页面滚动后会错位。
 *
 * 【为什么每次都要减去画布的 rect】
 * 画布不一定从屏幕 (0,0) 开始 —— 页面可能有边距、滚动条、
 * 或者将来 UI 面板占了左边一块。用 getBoundingClientRect() 拿到画布
 * 在视口中的实际位置，减掉它就得到画布内部坐标。
 */
export class Mouse {
  /** 鼠标在画布内的坐标（像素） */
  readonly position = new Vec2();
  /** 左键是否按着 */
  leftDown = false;
  /** 右键是否按着 */
  rightDown = false;

  private canvas: HTMLCanvasElement;
  /** CSS 准星元素 */
  private cursorEl: HTMLElement | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.cursorEl = document.getElementById('cursor');

    window.addEventListener('mousemove', this.onMove);
    window.addEventListener('mousedown', this.onDown);
    window.addEventListener('mouseup', this.onUp);
    window.addEventListener('blur', this.onBlur);
    // 右键会弹出浏览器上下文菜单，游戏中应该屏蔽
    window.addEventListener('contextmenu', this.onContextMenu);
  }

  private updatePosition(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();

    // 把鼠标位置钳制到画布范围内。
    //
    // 为什么需要钳制？
    //   玩家可能把鼠标移出窗口（或移出画布区域）。如果不钳制，
    //   坐标会跑到画布外，"鼠标相对飞机的方向"就失去意义 ——
    //   飞机会一直朝一个屏幕外的方向转，玩家完全无法操控。
    //
    //   钳制后，鼠标在画布外时，飞机始终朝向画布边缘的方向，
    //   玩家把鼠标拉回来就能继续正常操控。
    const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, clientY - rect.top));
    this.position.set(x, y);

    // 同步 CSS 准星到指针位置
    if (this.cursorEl) {
      this.cursorEl.style.transform = `translate(${clientX}px, ${clientY}px)`;
    }
  }

  private readonly onMove = (e: MouseEvent): void => {
    this.updatePosition(e.clientX, e.clientY);
  };

  private readonly onDown = (e: MouseEvent): void => {
    this.updatePosition(e.clientX, e.clientY);
    if (e.button === 0) this.leftDown = true;
    if (e.button === 2) this.rightDown = true;
  };

  private readonly onUp = (e: MouseEvent): void => {
    if (e.button === 0) this.leftDown = false;
    if (e.button === 2) this.rightDown = false;
  };

  /** 窗口失焦时收不到 mouseup，会导致"卡键"（一直以为鼠标按着） */
  private readonly onBlur = (): void => {
    this.leftDown = false;
    this.rightDown = false;
  };

  private readonly onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };
}
