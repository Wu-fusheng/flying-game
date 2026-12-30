/**
 * 模式切换 UI（教学关 ↔ 正式关卡）。
 *
 * 【为什么用 DOM 按钮而不是画在 canvas 上】
 *   1. 交互可靠 —— DOM 自带 hover / focus / 点击态，不用自己写命中检测
 *   2. 可访问 —— 键盘 Tab 能聚焦，屏幕阅读器能朗读
 *   3. 不污染游戏逻辑 —— canvas 里不用管按钮的按下/悬停状态
 *
 * 【模式切换为什么要完整重置】
 *   教学关和正式关的敌机、靶机、弹药、进度完全不同。
 *   如果不重置，玩家会看到"切到教学关还带着 3 架僚机"这种脏状态。
 *   具体的重置逻辑在 Game.switchMode() 里。
 */
export type GameMode = 'tutorial' | 'level1';

/** 模式切换按钮的回调 */
export interface ModeSwitchOptions {
  /** 切换到新模式时调用 */
  onSwitch: (mode: GameMode) => void;
  /** 初始模式，用于高亮对应按钮 */
  initialMode: GameMode;
}

export function setupModeSwitch(options: ModeSwitchOptions): void {
  const nav = document.getElementById('mode-switch');
  if (!nav) return;

  const buttons = Array.from(
    nav.querySelectorAll<HTMLButtonElement>('button[data-mode]'),
  );

  /** 更新高亮状态 */
  const highlight = (mode: GameMode): void => {
    for (const btn of buttons) {
      const isActive = btn.dataset.mode === mode;
      btn.classList.toggle('active', isActive);
    }
  };

  for (const btn of buttons) {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode as GameMode | undefined;
      if (!mode) return;
      options.onSwitch(mode);
      highlight(mode);
    });
  }

  highlight(options.initialMode);

  // 暴露给外部（例如 Game 内部自动切模式时同步高亮）
  (nav as unknown as { __highlight?: (m: GameMode) => void }).__highlight =
    highlight;
}

/**
 * 同步模式按钮的高亮状态。
 * 供游戏内部自动切换模式（如教学完成后进入正式关）时调用。
 */
export function syncModeSwitch(mode: GameMode): void {
  const nav = document.getElementById('mode-switch');
  if (!nav) return;
  const fn = (nav as unknown as { __highlight?: (m: GameMode) => void })
    .__highlight;
  fn?.(mode);
}
