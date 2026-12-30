import { CONFIG } from '../engine/config';
import { Vec2 } from '../engine/vec2';

/**
 * 游戏状态机。
 *
 * 【为什么需要状态机】
 * 飞行游戏有多个互斥状态：飞行中、失控下坠、坠毁爆炸、教程中。
 * 如果用一堆 boolean 变量拼在一起，逻辑会互相干扰
 * （比如"坠毁了还能开火吗？"这种问题会到处冒出来）。
 * 用枚举 + 明确的切换函数，可以保证任何时刻只有一个状态生效。
 */
export type GamePhase =
  | 'flying' // 正常飞行
  | 'stalling' // 失控下坠（体力耗尽）
  | 'crashed' // 已坠毁
  | 'tutorial'; // 教程关卡中（行为同 flying，但有引导）

/** 坠毁动画状态 */
export interface CrashState {
  /** 坠毁后的时间（秒），用于播放动画 */
  elapsed: number;
  /** 爆炸是否已播放完毕 */
  finished: boolean;
  /** 残骸位置 */
  debrisPosition: Vec2;
}

/** 坠毁后多久判定为撞地 */
const CRASH_IMPACT_TIME = 1.6;

/**
 * 更新坠毁动画。
 *
 * 俯视 2D 游戏没有高度，所以"坠毁"表现为：
 *   飞机失去动力、螺旋下坠（持续减速 + 随机滚转）→ 触地爆炸
 * 这样既给了玩家"要完蛋了"的紧张感，也有明确的终点。
 *
 * @returns 是否刚刚触地爆炸
 */
export function updateCrash(
  state: CrashState,
  dt: number,
  plane: { speed: number; heading: number },
  rng: () => number,
): boolean {
  state.elapsed += dt;

  // 失控：快速失去速度，同时随机滚转。
  // 俯视视角下"下坠"看不见高度，所以用螺旋（一边减速一边转圈）
  // 来表现失控感 —— 这是 2D 俯视游戏表现坠落的标准手法。
  plane.speed = Math.max(0, plane.speed - 220 * dt);
  plane.heading += (rng() - 0.5) * 5.5 * dt;

  // 触地时刻
  if (state.elapsed >= CRASH_IMPACT_TIME && !state.finished) {
    state.finished = true;
    return true;
  }
  return false;
}

/** 创建坠毁状态 */
export function createCrashState(position: Vec2): CrashState {
  return {
    elapsed: 0,
    finished: false,
    debrisPosition: position.clone(),
  };
}

/**
 * 失速判定。
 *
 * 【物理原理】
 * 飞机靠机翼升力飞行，速度太低升力不足就会失速下坠。
 * 但俯视 2D 里我们不模拟高度，失速主要表现为"推不动"——
 * 油门再大也飞不快。真实飞机这时会低头俯冲加速来重新获得速度。
 *
 * 这里做简化：速度过低时推力效率下降，给玩家一个"推不动"的直观反馈。
 */
export function applyStall(
  throttle: number,
  speed: number,
  minEffectiveSpeed: number = 60,
): number {
  if (speed >= minEffectiveSpeed) return throttle;
  // 速度不足时推力按比例衰减
  const factor = speed / minEffectiveSpeed;
  return throttle * (0.35 + 0.65 * factor);
}

/** 供外部查询的常量 */
export const CRASH_CONFIG = {
  impactTime: CRASH_IMPACT_TIME,
  /** 重生时的无敌时间（防止连锁死亡） */
  respawnInvincible: 2.0,
  /** 爆炸粒子数量 */
  particleCount: 26,
};
