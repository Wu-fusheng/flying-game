import { drawCenterText } from './ui';
import type { Tutorial } from './tutorial';

/**
 * 教程界面绘制。
 *
 * 【布局】
 *   左上角：大提示框（标题 + 教学说明）—— 玩家的注意力主要在屏幕中心，
 *           提示放在左上不遮挡视野
 *   右上角：当前目标 + 进度条 —— 随时能看到"还差多少"
 *   中央：步骤完成时的闪烁提示 —— 强化正反馈
 */
export function drawTutorial(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  tutorial: Tutorial,
): void {
  const step = tutorial.current;

  // ── 左侧：教学说明框 ──
  //
  // 起始 y 用 44 而不是 20：顶部居中的航向罗盘条占据了 y=12~36，
  // 教程框从 y=20 开始会在窄视口下与罗盘条重叠（实测 1000px 宽时撞上）。
  // 放到 y=44 后与右上角的"当前目标"框同一行，任何视口宽度都不会重叠。
  if (step) {
    const boxX = 20;
    const boxY = 44;
    const boxW = 330;
    const lines = step.hint.split('\n');
    const boxH = 74 + lines.length * 20;

    // 背板（半透明，让游戏画面仍可见）
    ctx.save();
    ctx.fillStyle = 'rgba(8, 16, 28, 0.82)';
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.strokeStyle = 'rgba(79, 195, 247, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(boxX, boxY, boxW, boxH);

    // 左侧色条表示进度
    const progress = tutorial.progress;
    ctx.fillStyle = 'rgba(79, 195, 247, 0.85)';
    ctx.fillRect(boxX, boxY, 4, boxH * progress);

    // 步骤序号
    ctx.fillStyle = 'rgba(79, 195, 247, 0.9)';
    ctx.font = 'bold 11px "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(
      `教程 ${tutorial.stepIndex + 1} / ${tutorial.stepIndex + 1 + (7 - tutorial.stepIndex - 1)}`,
      boxX + 16,
      boxY + 12,
    );

    // 标题
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 19px "Segoe UI", sans-serif';
    ctx.fillText(step.title, boxX + 16, boxY + 30);

    // 说明文字
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.font = '13px "Segoe UI", sans-serif';
    lines.forEach((line, i) => {
      ctx.fillText(line, boxX + 16, boxY + 58 + i * 20);
    });

    ctx.restore();
  }

  // ── 右上角：当前目标 + 进度条 ──
  if (step) {
    const boxW = 250;
    const boxX = width - boxW - 20;
    const boxY = 44;
    const boxH = 54;

    ctx.save();
    ctx.fillStyle = 'rgba(8, 16, 28, 0.75)';
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1;
    ctx.strokeRect(boxX, boxY, boxW, boxH);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.font = '11px "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('当前目标', boxX + 12, boxY + 9);

    ctx.fillStyle = '#ffffff';
    ctx.font = '13px "Segoe UI", sans-serif';
    ctx.fillText(step.objective, boxX + 12, boxY + 24);

    // 进度条
    const barX = boxX + 12;
    const barY = boxY + 42;
    const barW = boxW - 24;
    const barH = 5;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.fillRect(barX, barY, barW, barH);
    ctx.fillStyle = '#4fc3f7';
    ctx.fillRect(barX, barY, barW * tutorial.progress, barH);

    ctx.restore();
  }

  // ── 中央：需要玩家按键操作的醒目提示 ──
  // 导弹步骤如果没开扫描模式，玩家会不知道该按 S。
  // 这里给一个闪烁的醒目提示，避免卡在"不知道下一步做什么"。
  if (step && step.id === 'missile' && !tutorial.context.lock.scanning) {
    const blink = Math.sin(tutorial.stepElapsed * 6) > -0.3;
    if (blink) {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 214, 10, 0.95)';
      ctx.font = 'bold 20px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('按 S 开启导弹扫描模式', width / 2, height / 2 + 40);
      ctx.restore();
    }
  }

  // ── 中央：完成提示 ──
  if (tutorial.flashMessage) {
    const alpha = Math.min(1, tutorial.flashTimer * 1.6);
    ctx.save();
    ctx.globalAlpha = alpha;
    drawCenterText(ctx, tutorial.flashMessage, width / 2, height / 2 - 130, {
      font: 'bold 30px "Segoe UI", sans-serif',
      color: tutorial.completed ? '#4fc3f7' : '#ffd60a',
    });
    ctx.restore();
  }

  // ── 教学完成：全屏结算 + 进入正式关卡的提示 ──
  if (tutorial.completed) {
    const cx = width / 2;
    const cy = height / 2;

    ctx.save();
    // 半透明遮罩，把战场压暗
    ctx.fillStyle = 'rgba(4, 8, 16, 0.72)';
    ctx.fillRect(0, 0, width, height);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = '#4fc3f7';
    ctx.font = 'bold 40px "Segoe UI", sans-serif';
    ctx.fillText('教学完成', cx, cy - 60);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.font = '16px "Segoe UI", sans-serif';
    ctx.fillText(
      '你已经掌握了飞行、节流阀、过载、机枪、雷达与导弹',
      cx,
      cy - 14,
    );
    ctx.fillText('接下来是正式关卡：1 架 7-ZQ 长机 + 5 架僚机', cx, cy + 12);

    // 进入提示（闪烁）
    const blink = Math.sin(tutorial.resultTimer * 5) > -0.3;
    if (blink && tutorial.resultTimer > 1) {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 18px "Segoe UI", sans-serif';
      ctx.fillText('按 空格 进入正式关卡', cx, cy + 70);
    }

    ctx.restore();
  }
}
