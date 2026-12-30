import { CONFIG } from '../engine/config';
import type { GForceInfo } from '../engine/stamina';
import type { LockInfo } from './lock';

/**
 * 新手教程关卡。
 *
 * 【设计思路：分步骤引导】
 * 每一步只教一个概念，完成后才解锁下一步。
 * 这样玩家不会被要求用还没学会的操作 —— 比如还没学会飞就让你打导弹。
 *
 * 【每一步的结构】
 *   - title       标题（教什么）
 *   - hint        详细说明（怎么做）
 *   - progress    当前进度 0~1
 *   - condition   完成判定
 *   - onEnter     进入这步时的准备（通常没有）
 *
 * 教程系统的状态由 Game 每帧调用 update() 推进，
 * 检测到完成条件就进入下一步。
 */

/** 教程步骤定义 */
export interface TutorialStep {
  /** 步骤 id */
  id: string;
  /** 标题 */
  title: string;
  /** 操作提示 */
  hint: string;
  /** 右上角的目标提示 */
  objective: string;
  /** 完成条件检测。返回进度 0~1，>=1 表示完成 */
  check: (ctx: TutorialContext) => number;
  /** 进入本步骤时重置的进度计数 */
  reset?: (ctx: TutorialContext) => void;
}

/** 教程上下文：给检测函数提供游戏状态 */
export interface TutorialContext {
  /** 玩家累计飞行距离（像素） */
  distanceFlown: number;
  /** 当前节流阀 */
  throttle: number;
  /** 累计使用紧急加速的次数 */
  boostCount: number;
  /** 过载信息 */
  gForce: GForceInfo;
  /** 累计击毁靶机数 */
  kills: number;
  /** 本步骤内击毁数（用于"再击毁一架"这类条件） */
  stepKills: number;
  /** 是否用雷达发现过目标 */
  radarDetected: boolean;
  /** 锁定信息 */
  lock: LockInfo;
  /** 累计发射导弹数 */
  missilesFired: number;
  /** 累计用导弹击毁的靶机数 */
  missileKills: number;
}

/**
 * 教程步骤表。
 *
 * 顺序即教学顺序：先学会飞，再学油门，再学武器，最后学导弹。
 */
export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    id: 'basic-flight',
    title: '基础飞行',
    hint: '移动鼠标，飞机机头会朝鼠标方向转向。\n把鼠标拉远可以加大油门。',
    objective: '累计飞行 300 像素',
    check: (ctx) => Math.min(1, ctx.distanceFlown / 300),
  },
  {
    id: 'throttle',
    title: '节流阀',
    hint: '鼠标离飞机越近油门越小，越远油门越大。\n试着把鼠标拉到远处，看右下的节流阀表。',
    objective: '把节流阀推到 80% 以上',
    check: (ctx) => Math.min(1, ctx.throttle / 0.8),
  },
  {
    id: 'boost',
    title: '紧急加速',
    hint: '按住鼠标左键可触发紧急加速，节流阀会达到 110%。\n持续时间有限，用完需要冷却。',
    objective: '使用一次紧急加速',
    check: (ctx) => Math.min(1, ctx.boostCount),
  },
  {
    id: 'gforce',
    title: '过载与体力',
    hint: '高速时猛打方向会产生过载（G 值）。\nG 超过 3 会消耗体力，体力耗尽就会失控坠毁。\n看到画面边缘变黑就说明体力不多了。',
    objective: '做一次 4G 以上的过载',
    check: (ctx) => Math.min(1, ctx.gForce.g / 4),
  },
  {
    id: 'gun',
    title: '机枪',
    hint: '按住空格发射机枪。\n注意黄色的圈 —— 那是子弹的提前量，打移动目标要瞄那里。',
    objective: '用机枪击毁 1 架靶机',
    check: (ctx) => Math.min(1, ctx.stepKills),
    reset: (ctx) => {
      ctx.stepKills = 0;
    },
  },
  {
    id: 'radar',
    title: '雷达',
    hint: '左下角是扫描式雷达，红点代表范围内的敌机。\n被扫描线扫过的目标会变亮，说明它刚被探测到。',
    objective: '让扫描线扫到一架靶机',
    check: (ctx) => (ctx.radarDetected ? 1 : 0),
  },
  {
    id: 'missile',
    title: '导弹',
    hint: '按 S 开启扫描模式，保持机头对准目标 3 秒完成锁定，\n再按 F 发射导弹。导弹会自动追踪。',
    objective: '用导弹击毁 1 架靶机',
    check: (ctx) => Math.min(1, ctx.missileKills),
    reset: (ctx) => {
      ctx.missileKills = 0;
    },
  },
];

/** 教程运行时状态 */
export class Tutorial {
  /** 当前步骤索引 */
  stepIndex = 0;
  /** 是否已完成全部步骤 */
  completed = false;
  /** 每一步开始的时间（用于显示提示动画） */
  stepElapsed = 0;
  /** 步骤切换时的提示（"完成！"之类） */
  flashMessage = '';
  /** 闪光消息剩余时间 */
  flashTimer = 0;
  /** 教程完成后的计时（用于延后接受"进入正式关卡"的输入） */
  resultTimer = 0;

  readonly context: TutorialContext = {
    distanceFlown: 0,
    throttle: 0,
    boostCount: 0,
    gForce: { g: 0, overThreshold: false, excess: 0 },
    kills: 0,
    stepKills: 0,
    radarDetected: false,
    lock: {
      state: 'idle',
      target: null,
      progress: 0,
      scanning: false,
    },
    missilesFired: 0,
    missileKills: 0,
  };

  /** 当前步骤 */
  get current(): TutorialStep | null {
    return this.completed ? null : TUTORIAL_STEPS[this.stepIndex];
  }

  /** 当前进度 0~1 */
  get progress(): number {
    return this.current ? this.current.check(this.context) : 1;
  }

  /**
   * 重置教程到第 1 步。
   *
   * 模式切换时用：教学关和正式关的进度必须互相独立，
   * 从正式关切回教学关时应该状态干净。
   */
  reset(): void {
    this.stepIndex = 0;
    this.completed = false;
    this.stepElapsed = 0;
    this.flashMessage = '';
    this.flashTimer = 0;
    this.resultTimer = 0;

    const ctx = this.context;
    ctx.distanceFlown = 0;
    ctx.throttle = 0;
    ctx.boostCount = 0;
    ctx.gForce = { g: 0, overThreshold: false, excess: 0 };
    ctx.kills = 0;
    ctx.stepKills = 0;
    ctx.radarDetected = false;
    ctx.lock = {
      state: 'idle',
      target: null,
      progress: 0,
      scanning: false,
    };
    ctx.missilesFired = 0;
    ctx.missileKills = 0;
  }

  update(dt: number): void {
    this.stepElapsed += dt;

    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      if (this.flashTimer === 0) this.flashMessage = '';
    }

    if (this.completed) return;

    // 检查当前步骤是否完成
    if (this.progress >= 1) {
      this.advance();
    }
  }

  /** 进入下一步 */
  private advance(): void {
    this.flashMessage = '完成！';
    this.flashTimer = 1.6;

    this.stepIndex++;
    this.stepElapsed = 0;

    if (this.stepIndex >= TUTORIAL_STEPS.length) {
      this.completed = true;
      this.flashMessage = '教程完成！';
      this.flashTimer = 5;
      return;
    }

    // 重置新步骤的计数器
    const step = TUTORIAL_STEPS[this.stepIndex];
    step.reset?.(this.context);
  }

  /**
   * 记录一次击毁（区分是否导弹击杀）。
   */
  onKill(byMissile: boolean): void {
    this.context.kills++;
    this.context.stepKills++;
    if (byMissile) this.context.missileKills++;
  }
}

/** 供外部查询：某一步是否涉及过载教学 */
export const TUTORIAL_GFORCE_STEP = TUTORIAL_STEPS.findIndex(
  (s) => s.id === 'gforce',
);

/** 供外部查询：雷达范围（教程里要提示） */
export const RADAR_RANGE = CONFIG.radar.range;
