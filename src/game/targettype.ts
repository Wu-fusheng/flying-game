import { Vec2 } from '../engine/vec2';

/**
 * 武器系统可瞄准的目标接口。
 *
 * 【为什么单独定义】
 * 机枪、导弹、瞄准辅助三个系统都要引用目标对象，
 * 如果各自写一份 `{position, velocity, hp}`，
 * 一旦需要更多字段（比如 destroyed）就会漏改，导致类型对不上、
 * 运行时静默失败。统一用一个接口，从根上避免这个问题。
 */
export interface AimableTarget {
  /** 位置（世界坐标） */
  position: Vec2;
  /** 速度向量 */
  velocity: Vec2;
  /** 剩余血量 */
  hp: number;
  /** 是否已被击毁 */
  destroyed: boolean;
  /** 是否是 Boss（7-ZQ）—— 决定导弹抗性等特殊规则 */
  isBoss?: boolean;
}
