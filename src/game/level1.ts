import { CONFIG } from '../engine/config';
import { Vec2 } from '../engine/vec2';
import {
  BOSS_KIND,
  createEnemy,
  WINGMAN_KIND,
  type EnemyAircraft,
} from './enemy';

/**
 * 关卡 1 的编排：1 架 7-ZQ（长机）+ 5 架僚机的编队遭遇战。
 *
 * 【战斗流程】
 *   1. 任务简报 → 玩家按空格开始
 *   2. 编队出场：7-ZQ 居中，僚机左右展开
 *   3. 交战：僚机各自为战，不互相支援
 *   4. 【关键】玩家一旦挑战 7-ZQ（锁定或命中它），
 *      所有僚机立即集结 → 火力威胁倍增
 *   5. 两条胜利路径：
 *      - 先打掉全部僚机 → 7-ZQ 独自应战（最终 Boss 战）
 *      - 先打掉 7-ZQ    → 剩余僚机失去攻击能力，但仍须击毁才能通关
 *   6. 全部击毁 → 通关
 *
 * 【为什么"失去攻击能力"但仍要击毁】
 * 这是需求明确指定的：7-ZQ 被击毁后，僚机士气崩溃失去攻击能力，
 * 但玩家仍需把它们全部清掉才能通关。
 * 这样设计有两个好处：
 *   - 玩家可以选择"先拆掉 Boss 再慢慢清场"或"先清场再打 Boss"两条路线
 *   - 不会让玩家以为"打掉 Boss 就结束了"而漏掉剩余目标
 */
export type LevelPhase =
  | 'briefing' // 任务简报
  | 'deploying' // 编队出场
  | 'engaged' // 交战
  | 'victory' // 通关
  | 'defeat'; // 失败

export interface LevelState {
  /** 当前阶段 */
  phase: LevelPhase;
  /** 出场动画进度 0~1 */
  deployProgress: number;
  /** 7-ZQ 是否已参战（触发僚机集结） */
  bossEngaged: boolean;
  /** 僚机是否已集结 */
  rallyMode: boolean;
  /** 7-ZQ 是否已被击毁 */
  bossDown: boolean;
  /** 已击毁的僚机数 */
  wingmenDown: number;
  /** 通关提示显示时间 */
  resultTimer: number;
}

export const LEVEL_1 = {
  /** 关卡编号 */
  number: 1,
  /** 关卡名 */
  name: '第一关 · 遭遇',
  /** 任务简报 */
  briefing: [
    '敌机编队正在接近。',
    '长机 7-ZQ 带领 5 架僚机。',
    '击毁全部 6 架敌机即可完成任务。',
    '',
    '注意：一旦你挑战 7-ZQ，僚机会全部赶来支援。',
  ],
  /** 任务目标（右上角显示） */
  objective: '击毁 7-ZQ 与全部 5 架僚机',
  /** 编队出场时的编队偏移 */
  formation: [
    // 7-ZQ 居中
    { x: 0, y: 0 },
    // 僚机：前两架在前排，两架在侧翼，一架在后排
    { x: -320, y: -180 },
    { x: 320, y: -180 },
    { x: -420, y: 120 },
    { x: 420, y: 120 },
    { x: 0, y: 260 },
  ],
  /** 出场位置（相对玩家） */
  deployOffset: { x: 1400, y: -600 },
  /** 出场所用时间（秒） */
  deployDuration: 3.2,
  /** 玩家挑战 7-ZQ 的距离阈值（进入这个范围即视为挑战） */
  bossChallengeRange: 900,
  /** 僚机集结的距离（相对玩家） */
  rallyRange: 420,
} as const;

/** 创建关卡状态 */
export function createLevelState(): LevelState {
  return {
    phase: 'briefing',
    deployProgress: 0,
    bossEngaged: false,
    rallyMode: false,
    bossDown: false,
    wingmenDown: 0,
    resultTimer: 0,
  };
}

/**
 * 生成关卡 1 的敌机编队。
 *
 * @param playerPosition 玩家位置（编队以此为基准布置）
 * @param rng             随机数
 */
export function spawnLevel1Enemies(
  playerPosition: Vec2,
  rng: () => number = Math.random,
): EnemyAircraft[] {
  const enemies: EnemyAircraft[] = [];

  LEVEL_1.formation.forEach((offset, i) => {
    const isBoss = i === 0;
    const pos = new Vec2(
      playerPosition.x + LEVEL_1.deployOffset.x + offset.x,
      playerPosition.y + LEVEL_1.deployOffset.y + offset.y,
    );

    // 全部朝玩家方向飞
    const heading = Math.atan2(
      playerPosition.y - pos.y,
      playerPosition.x - pos.x,
    );

    const enemy = createEnemy(
      isBoss ? BOSS_KIND : WINGMAN_KIND,
      pos,
      heading,
      rng,
    );

    // 出场期间先保持"编队巡航"：由关卡逻辑统一驱动，
    // 这里标记一个初始状态
    enemy.state = 'patrol';
    enemies.push(enemy);
  });

  return enemies;
}

/**
 * 更新关卡逻辑。
 *
 * @param enemies  敌机列表
 * @param playerPos 玩家位置
 * @param bossDamaged 本帧 7-ZQ 是否受到伤害（玩家开始挑战它了）
 * @param bossLocked  本帧玩家是否锁定 7-ZQ
 * @param rng       随机数
 */
export function updateLevel(
  state: LevelState,
  enemies: readonly EnemyAircraft[],
  playerPos: Vec2,
  bossDamaged: boolean,
  bossLocked: boolean,
  dt: number,
): void {
  switch (state.phase) {
    case 'briefing':
      // 等玩家按空格
      break;

    case 'deploying': {
      // 编队出场：敌机从远处飞向战斗位置
      state.deployProgress = Math.min(
        1,
        state.deployProgress + dt / LEVEL_1.deployDuration,
      );
      if (state.deployProgress >= 1) {
        state.phase = 'engaged';
      }
      break;
    }

    case 'engaged': {
      // ── 检查 7-ZQ 是否被挑战 ──
      const boss = enemies.find((e) => e.isBoss);
      if (boss && !boss.destroyed) {
        const dist = Math.hypot(
          boss.position.x - playerPos.x,
          boss.position.y - playerPos.y,
        );

        // 触发条件：玩家锁定它 / 打到它 / 靠近到一定距离
        if (
          !state.bossEngaged &&
          (bossDamaged || bossLocked || dist < LEVEL_1.bossChallengeRange)
        ) {
          state.bossEngaged = true;
          state.rallyMode = true;
        }
      } else if (boss && boss.destroyed) {
        state.bossDown = true;
        // 7-ZQ 被击毁 → 僚机失去攻击能力
        for (const e of enemies) {
          if (!e.isBoss) {
            e.disarmed = true;
          }
        }
        state.rallyMode = false;
      }

      // ── 统计击毁数 ──
      let wingmenDown = 0;
      let allDead = true;
      for (const e of enemies) {
        if (e.isBoss) {
          if (!e.destroyed) allDead = false;
        } else if (e.destroyed) {
          wingmenDown++;
        } else {
          allDead = false;
        }
      }
      state.wingmenDown = wingmenDown;

      // ── 胜利判定：全部击毁 ──
      if (allDead && enemies.length > 0) {
        state.phase = 'victory';
        state.resultTimer = 0;
      }
      break;
    }

    case 'victory':
    case 'defeat':
      state.resultTimer += dt;
      break;
  }
}

/**
 * 僚机集结的判定。
 *
 * 需求："僚机彼此不会互相支援，但当 7-ZQ 与玩家遭遇时会全部赶来"
 *
 * 关键细节：**一旦集结就保持集结**（直到 7-ZQ 被击毁）。
 * 如果集结状态会随距离反复开关，僚机会在"集结/散开"之间抖动，
 * 看起来很蠢，而且玩家无法预测。
 */
export function shouldRally(
  state: LevelState,
  enemies: readonly EnemyAircraft[],
): boolean {
  // 7-ZQ 已被击毁 → 集结解除（僚机也失去攻击能力）
  if (state.bossDown) return false;
  return state.rallyMode;
}

/**
 * 关卡进度摘要（供 UI 显示）。
 */
export interface LevelProgress {
  /** 7-ZQ 是否存活 */
  bossAlive: boolean;
  /** 7-ZQ 血量比例 0~1 */
  bossHpRatio: number;
  /** 僚机击毁数 */
  wingmenDown: number;
  /** 僚机总数 */
  wingmenTotal: number;
  /** 是否已进入集结状态 */
  rallied: boolean;
}

export function getLevelProgress(
  state: LevelState,
  enemies: readonly EnemyAircraft[],
): LevelProgress {
  const boss = enemies.find((e) => e.isBoss);
  const wingmen = enemies.filter((e) => !e.isBoss);

  return {
    bossAlive: boss ? !boss.destroyed : false,
    bossHpRatio: boss && !boss.destroyed ? boss.hp / boss.maxHp : 0,
    wingmenDown: state.wingmenDown,
    wingmenTotal: wingmen.length,
    rallied: state.rallyMode,
  };
}

/** 僚机总数（供 UI 与需求核对） */
export const LEVEL_1_WINGMAN_COUNT = LEVEL_1.formation.length - 1;

/** 敌机总数 */
export const LEVEL_1_TOTAL_ENEMIES = LEVEL_1.formation.length;

/** 供调参参考：僚机的射速与伤害 */
export const LEVEL_1_ENEMY_STATS = {
  wingmanGunFireRate: WINGMAN_KIND.gunFireRate,
  wingmanGunDamage: WINGMAN_KIND.gunDamage,
  bossGunFireRate: BOSS_KIND.gunFireRate,
  bossGunDamage: BOSS_KIND.gunDamage,
  gunBulletSpeed: CONFIG.gun.bulletSpeed * 0.72,
};
