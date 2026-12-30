/**
 * 应用入口：只负责装配。
 *
 * 具体游戏逻辑在 game/game.ts 里。
 */
import { setupCanvas } from './core/canvas';
import { Input } from './core/input';
import { Mouse } from './core/mouse';
import { GameLoop } from './core/loop';
import { CONFIG } from './engine/config';
import { Game } from './game/game';
import { setupModeSwitch, syncModeSwitch } from './game/modeswitch';

function bootstrap(): void {
  const canvas = document.getElementById('game') as HTMLCanvasElement | null;
  if (!canvas) {
    console.error('[Flying] 未找到 #game 画布，游戏未启动。');
    return;
  }

  const { ctx, size } = setupCanvas(canvas);
  const input = new Input();
  const mouse = new Mouse(canvas);

  // 模式选择：默认教学关（正常流程是"教学 → 正式关"），
  // 用 ?mode=level1 可直达正式关卡（调试或直接给别人看正式关时用）
  const params = new URLSearchParams(window.location.search);
  const mode: 'tutorial' | 'level1' =
    params.get('mode') === 'level1' ? 'level1' : 'tutorial';

  const game = new Game(ctx, size.width, size.height, mouse, input, mode);

  // 模式切换按钮（右上角）
  setupModeSwitch({
    initialMode: mode,
    onSwitch: (next) => game.switchMode(next),
  });

  const loop = new GameLoop(
    (dt) => game.update(dt),
    () => game.render(),
  );
  loop.start();

  // 调试信息挂到全局，方便在浏览器控制台查看
  Object.assign(window as unknown as Record<string, unknown>, {
    __flying: { game, config: CONFIG, input, mouse },
  });

  // 游戏内部自动切模式（如教学完成后进入正式关）时同步按钮高亮
  const originalSwitch = game.switchMode.bind(game);
  game.switchMode = (next: 'tutorial' | 'level1') => {
    originalSwitch(next);
    syncModeSwitch(next);
  };
}

bootstrap();
