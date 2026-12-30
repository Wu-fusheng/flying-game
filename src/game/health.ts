import { CONFIG } from '../engine/config';

/**
 * 玩家生命值系统。
 *
 * 【为什么要无敌时间】
 * 正式关卡里敌机会集火。没有无敌时间的话，
 * 6 架敌机一轮齐射（每发 8 伤害）会在同一帧打掉 48 点血，
 * 玩家连"我被打了"都来不及反应就被秒。
 *
 * 1.2 秒无敌给了玩家"躲开 → 调整 → 反击"的完整节奏。
 * 这是行业标准做法（很多空战游戏都有受击后的短暂无敌）。
 */
export interface PlayerHealth {
  /** 当前血量 */
  hp: number;
  /** 最大血量 */
  maxHp: number;
  /** 无敌剩余时间（秒） */
  invincibility: number;
  /** 是否已死亡 */
  dead: boolean;
  /** 受击后的屏幕红闪强度 0~1 */
  damageFlash: number;
}

/**
 * 玩家最大生命值。
 *
 * 正式关卡比教程宽松：教程里敌机不攻击，玩家不会受伤；
 * 正式关卡有 6 架敌机围攻，需要更多容错。
 */
export const PLAYER_MAX_HP = 120;

/** 创建初始生命值 */
export function createHealth(maxHp = PLAYER_MAX_HP): PlayerHealth {
  return {
    hp: maxHp,
    maxHp,
    invincibility: 0,
    dead: false,
    damageFlash: 0,
  };
}

/**
 * 对玩家造成伤害。
 *
 * @returns 实际扣除的血量（0 表示被无敌挡下）
 */
export function damagePlayer(health: PlayerHealth, amount: number): number {
  if (health.dead) return 0;
  if (health.invincibility > 0) return 0;

  const actual = Math.min(health.hp, amount);
  health.hp -= actual;
  health.damageFlash = 1;
  health.invincibility = 1.2; // 受击后短暂无敌

  if (health.hp <= 0) {
    health.hp = 0;
    health.dead = true;
  }

  return actual;
}

/**
 * 每帧更新生命值状态。
 */
export function updateHealth(health: PlayerHealth, dt: number): void {
  if (health.invincibility > 0) {
    health.invincibility = Math.max(0, health.invincibility - dt);
  }
  if (health.damageFlash > 0) {
    health.damageFlash = Math.max(0, health.damageFlash - dt * 1.6);
  }
}

/** 玩家碰撞半径（用于敌弹命中判定） */
export const PLAYER_HIT_RADIUS = CONFIG.plane.size * 0.45;
