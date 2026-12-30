/**
 * 键盘输入。
 *
 * 设计思路（重要）：
 *   不要在 keydown 事件里直接改游戏状态（比如"按下就往前飞一格"）。
 *   那样只能响应"按下的那一下"，按住不放就没反应了。
 *
 *   正确做法分两层：
 *     1. 事件层只负责记录「这个键现在是不是按着」
 *     2. 每帧的 update 里去读状态，决定飞机怎么动
 *
 *   这样按住不放能持续生效，多个键同时按也不会互相打断。
 */

/** 当前按着的键（存的是 KeyboardEvent.key 的值，如 'w' 'ArrowUp' ' '） */
export type KeyState = ReadonlySet<string>;

export class Input {
  private readonly pressed = new Set<string>();
  /**
   * 本帧内"刚按下"的键。
   *
   * 为什么要单独一个集合，而不是对比上一帧的按键状态？
   *   如果按下落在一帧内完成（极快的轻按），keydown 和 keyup 都会
   *   在两次 update 之间触发，pressed 集合会被清空，
   *   对比上一帧就检测不到这次按压。
   *   而在事件处理器里直接打标记，能保证"只要按过就一定被捕获"，
   *   哪怕按下和松开在同一帧内。
   */
  private readonly justPressedSet = new Set<string>();

  constructor(target: Window = window) {
    target.addEventListener('keydown', this.onKeyDown);
    target.addEventListener('keyup', this.onKeyUp);
    // 窗口失焦时收不到 keyup，会导致"卡键"（飞机一直往前飞）。
    // 失焦时把所有键清掉。
    target.addEventListener('blur', this.onBlur);
  }

  /**
   * 这个键现在是否按着。
   *
   * 用于"持续按住"型操作（如按住空格连发）。
   */
  isDown(key: string): boolean {
    return this.pressed.has(key);
  }

  /**
   * 这个键是否刚刚被按下（读取后立即清除标记）。
   *
   * 【为什么需要这个】
   * 快速轻按一个键（按下和松开在同一帧内完成）时，
   * 用 isDown() 检测可能完全错过 —— 因为 update 循环
   * 根本没机会看到"按着"的状态。
   *
   * 用于"切换"型操作（如按 S 开关扫描模式、按 F 发射导弹）。
   *
   * 【为什么是"读取即消费"而不是每帧统一清理】
   * 如果用"帧末统一清理标记"的做法，那么当 keydown 事件恰好发生在
   * update 之后、清理之前时，标记会被提前清掉，导致这次按键永远丢失
   * （表现就是"偶尔按 F 没反应"，极难复现和调试）。
   *
   * 读取即消费没有这个时序问题：不管事件什么时候到，
   * 一定被接下来的某次读取消费掉，且只消费一次。
   */
  isJustPressed(key: string): boolean {
    if (!this.justPressedSet.has(key)) return false;
    this.justPressedSet.delete(key); // 消费掉
    return true;
  }

  /** 任意一个键按着就返回 true，例如 isAnyDown('w', 'ArrowUp') */
  isAnyDown(...keys: string[]): boolean {
    return keys.some((k) => this.pressed.has(k));
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    // 阻止方向键和空格滚动页面
    if (e.key.startsWith('Arrow') || e.key === ' ') {
      e.preventDefault();
    }
    this.pressed.add(e.key);
    this.justPressedSet.add(e.key);
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.pressed.delete(e.key);
  };

  private readonly onBlur = (): void => {
    this.pressed.clear();
  };
}
