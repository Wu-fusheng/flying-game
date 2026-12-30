import { CONFIG } from './config';

/**
 * 飞行员体力（抗 G 能力）。
 *
 * 【真实航空是什么】
 * 飞行员能承受的过载有上限。战斗机飞行员座舱有抗 G 服和抗 G 呼吸装置，
 * 能扛住 8~9G。但即便是 9G，也只能坚持很短时间，而且会累积疲劳 ——
 * 这就是为什么空战里"开大 G 追着打"不能一直持续。
 *
 * 我们用体力值（0~1）表示这个"疲劳度"的抽象：
 *   体力满 = 精力充沛，能扛住高 G
 *   体力耗尽 = 抗 G 能力崩溃，飞行员失去意识 → 坠毁
 */
export interface StaminaState {
  /** 体力，0~1 */
  value: number;
  /** 是否已因体力耗尽而失控 */
  exhausted: boolean;
}

/** 过载计算结果 */
export interface GForceInfo {
  /** 当前 G 倍数 */
  g: number;
  /** 是否超过阈值（在消耗体力） */
  overThreshold: boolean;
  /** 超出的 G 值（用于计算消耗速度） */
  excess: number;
}

/**
 * 计算当前 G 值。
 *
 * 【向心加速度与速度成正比（不是平方）】
 * 物理公式 F = mv²/r（r 为转弯半径），而角速度 ω = v/r，
 * 两者联立可得 v²/r = v × ω。所以用角速度表示时：
 *
 *     a_向心 = v × ω
 *
 * 注意：若误写成 v² × ω 会让 G 值随速度平方级爆炸，完全失去意义。
 *
 * 这带来的游戏性后果：
 *   - 低速时猛打舵，G 值不高，扛得住
 *   - 高速时同样猛打舵，G 值成倍上升，可能直接晕过去
 *
 * 所以玩家必须学会"高速时轻点舵"，这是飞行游戏的核心技巧之一。
 *
 * 【关于 config 里的 gravity】
 * 它是"标定常数"，只用于把像素单位的加速度换算成玩家能理解的 G 值，
 * 不参与物理计算。取值使"满速满舵急转弯"约等于 6.3G ——
 * 这正是真实战斗机在高 G 状态下能承受的极限量级。
 *
 * @param speed       当前速度 px/s
 * @param turnRate    实际角速度 rad/s
 * @param throttle    节流阀 0~1.1
 */
export function computeGForce(
  speed: number,
  turnRate: number,
  throttle: number,
): GForceInfo {
  const { plane, gForce } = CONFIG;

  // 转向产生的向心加速度 px/s²  —— a = v × ω
  const centripetal = speed * turnRate;

  // 纵向净加速度：推力减去阻力
  const netLongitudinal =
    throttle * plane.maxThrust - plane.dragCoefficient * speed;

  // 合成过载（两个方向的正交加速度，用勾股定理合成）
  const totalAccel = Math.hypot(centripetal, netLongitudinal);

  // G 值下限为 1：平飞时飞行员本来就承受 1G 重力。
  //
  // 为什么要这个下限？
  //   不设下限时平飞 G≈0（推力与阻力平衡），读数看起来很怪 ——
  //   真实飞机平飞就是 1G，HUD 显示 0G 会让玩家困惑。
  //   而且有了 1G 基准，"3G 阈值"才有了清晰的物理含义：
  //   相当于承受三倍于平飞的过载。
  const g = Math.max(1, totalAccel / gForce.gravity);
  const excess = Math.max(0, g - gForce.threshold);

  return {
    g,
    overThreshold: excess > 0,
    excess,
  };
}

/**
 * 更新体力。
 *
 * @param dt   距上一帧的秒数
 * @param info 过载信息
 */
export function updateStamina(
  state: StaminaState,
  dt: number,
  info: GForceInfo,
): void {
  const { gForce } = CONFIG;

  if (info.overThreshold) {
    // 消耗体力：超出阈值越多，消耗越快
    state.value -= info.excess * gForce.drainPerGPerSec * dt;
  } else {
    // 没有过载时恢复（但不超过满值）
    state.value += gForce.recoverPerSec * dt;
  }

  // 钳制在 0~1
  state.value = Math.max(0, Math.min(1, state.value));

  // 体力耗尽
  if (state.value <= 0 && gForce.crashOnExhaustion) {
    state.exhausted = true;
  }
}

/** 创建初始体力状态 */
export function createStamina(): StaminaState {
  return { value: 1, exhausted: false };
}
