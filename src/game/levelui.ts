import { LEVEL_1, type LevelPhase, type LevelProgress } from './level1';

/**
 * 任务简报 / 结算界面。
 *
 * 【为什么要有简报】
 * 正式关卡开始前让玩家知道目标是什么，是行业惯例。
 * 同时也是给玩家一个"准备"的时间 —— 进入战斗就被打懵是糟糕的体验。
 */
export function drawBriefing(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  phase: LevelPhase,
  resultTimer: number,
): void {
  // 半透明遮罩，把战场压暗，突出文字
  ctx.save();
  ctx.fillStyle = 'rgba(4, 8, 16, 0.78)';
  ctx.fillRect(0, 0, width, height);

  if (phase === 'briefing') {
    drawBriefingContent(ctx, width, height, resultTimer);
  } else if (phase === 'victory') {
    drawVictory(ctx, width, height, resultTimer);
  } else if (phase === 'defeat') {
    drawDefeat(ctx, width, height, resultTimer);
  }

  ctx.restore();
}

/** 任务简报内容 */
function drawBriefingContent(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  resultTimer: number,
): void {
  const cx = width / 2;
  const top = height / 2 - 130;

  // 关卡编号
  ctx.fillStyle = 'rgba(79, 195, 247, 0.9)';
  ctx.font = 'bold 14px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`LEVEL ${LEVEL_1.number}`, cx, top);

  // 关卡名
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px "Segoe UI", sans-serif';
  ctx.fillText(LEVEL_1.name, cx, top + 34);

  // 分隔线
  ctx.strokeStyle = 'rgba(79, 195, 247, 0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - 160, top + 58);
  ctx.lineTo(cx + 160, top + 58);
  ctx.stroke();

  // 简报正文
  ctx.font = '15px "Segoe UI", sans-serif';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
  LEVEL_1.briefing.forEach((line, i) => {
    ctx.fillText(line, cx, top + 88 + i * 26);
  });

  // 目标框
  const objY = top + 88 + LEVEL_1.briefing.length * 26 + 16;
  ctx.fillStyle = 'rgba(255, 209, 102, 0.14)';
  ctx.fillRect(cx - 190, objY - 16, 380, 32);
  ctx.strokeStyle = 'rgba(255, 209, 102, 0.6)';
  ctx.strokeRect(cx - 190, objY - 16, 380, 32);
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 14px "Segoe UI", sans-serif';
  ctx.fillText(`任务目标：${LEVEL_1.objective}`, cx, objY);

  // 开始提示（闪烁）
  const blink = Math.sin(resultTimer * 5) > -0.3;
  if (blink) {
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 16px "Segoe UI", sans-serif';
    ctx.fillText('按 空格 开始战斗', cx, objY + 52);
  }
}

/** 通关结算 */
function drawVictory(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  resultTimer: number,
): void {
  const cx = width / 2;
  const cy = height / 2;

  ctx.fillStyle = '#4fc3f7';
  ctx.font = 'bold 44px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('任务完成', cx, cy - 40);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.font = '16px "Segoe UI", sans-serif';
  ctx.fillText('7-ZQ 与全部僚机已被击毁', cx, cy + 4);

  const blink = Math.sin(resultTimer * 5) > -0.3;
  if (blink && resultTimer > 1) {
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 15px "Segoe UI", sans-serif';
    ctx.fillText('按 空格 返回', cx, cy + 56);
  }
}

/** 失败结算 */
function drawDefeat(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  resultTimer: number,
): void {
  const cx = width / 2;
  const cy = height / 2;

  ctx.fillStyle = '#e74c3c';
  ctx.font = 'bold 44px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('任务失败', cx, cy - 40);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.font = '16px "Segoe UI", sans-serif';
  ctx.fillText('机体损毁', cx, cy + 4);

  const blink = Math.sin(resultTimer * 5) > -0.3;
  if (blink && resultTimer > 1) {
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 15px "Segoe UI", sans-serif';
    ctx.fillText('按 空格 重试', cx, cy + 56);
  }
}

/**
 * 关卡进度条（右上角）。
 *
 * 显示 7-ZQ 与僚机的击毁进度，让玩家随时知道还剩多少。
 */
export function drawLevelProgress(
  ctx: CanvasRenderingContext2D,
  width: number,
  progress: LevelProgress,
): void {
  const boxW = 210;
  const boxH = 62;
  const x = width - boxW - 20;
  const y = 92;

  ctx.save();
  ctx.fillStyle = 'rgba(8, 16, 28, 0.72)';
  ctx.fillRect(x, y, boxW, boxH);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, boxW, boxH);

  ctx.textBaseline = 'middle';

  // 7-ZQ 行
  ctx.fillStyle = progress.bossAlive ? '#e056fd' : '#7f8c8d';
  ctx.font = 'bold 12px "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('7-ZQ', x + 10, y + 15);

  // 血条
  const barX = x + 52;
  const barW = boxW - 62;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
  ctx.fillRect(barX, y + 10, barW, 9);
  ctx.fillStyle = progress.bossAlive ? '#e056fd' : '#555';
  ctx.fillRect(barX, y + 10, barW * progress.bossHpRatio, 9);

  if (!progress.bossAlive) {
    ctx.fillStyle = '#7f8c8d';
    ctx.font = '11px "Segoe UI", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('已击毁', x + boxW - 10, y + 15);
  }

  // 僚机行
  ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.font = '12px "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('僚机', x + 10, y + 38);

  ctx.textAlign = 'right';
  ctx.fillStyle =
    progress.wingmenDown === progress.wingmenTotal ? '#81c784' : '#ffffff';
  ctx.font = 'bold 12px "Segoe UI", sans-serif';
  ctx.fillText(
    `${progress.wingmenDown} / ${progress.wingmenTotal}`,
    x + boxW - 10,
    y + 38,
  );

  // 集结提示
  if (progress.rallied) {
    ctx.fillStyle = '#ff6b6b';
    ctx.font = 'bold 11px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('⚠ 僚机正在集结', x + boxW / 2, y + 53);
  }

  ctx.restore();
}
