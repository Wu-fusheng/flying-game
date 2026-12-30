import { CONFIG } from './config';
import { Vec2 } from './vec2';

/**
 * 飞机物理状态。
 *
 * 【为什么速度用"标量 + 朝向"而不是二维向量】
 * 真实飞机的推进力沿机头方向，阻力也沿速度方向反方向。如果速度始终
 * 沿机头，那么用"速度大小 speed + 朝向 angle"两个数就够描述整个运动，
 * 比二维向量简单得多。代价是暂时不支持侧滑（漂移），但教程关卡不需要。
 *
 * 如果以后想做惯性漂移/侧滑，把 speed 换成 Vec2 即可，接口不用大改。
 */
export interface PlaneState {
  /** 位置（世界坐标） */
  position: Vec2;
  /** 速度大小 px/s */
  speed: number;
  /** 机头朝向（弧度） */
  heading: number;
  /** 节流阀 0~1（紧急加速时可短暂超过 1） */
  throttle: number;
}

/**
 * 物理积分：把推力与阻力合成加速度，更新速度。
 *
 * 【为什么要有阻力】
 * 只有推力的话，推力恒定 → 速度无限增长，飞机几秒就飞出宇宙。
 * 加入与速度成正比的阻力后：
 *     加速度 = 推力加速度 - 阻力系数 × 速度
 * 当推力与阻力平衡时速度不再变化，这个速度叫"终端速度"：
 *     终端速度 = 最大推力加速度 / 阻力系数
 * 这是飞行手感的根本 —— 拉满油门，飞机加速到某个速度就再也快不了。
 * 阻力系数越小飞得越快，但操控会变得"飘"。
 */
export function integratePlane(state: PlaneState, dt: number): void {
  const { plane } = CONFIG;

  // 推力加速度：节流阀 × 最大推力加速度
  const thrustAccel = state.throttle * plane.maxThrust;

  // 阻力加速度：与速度成正比，方向与速度相反
  // 速度沿机头方向，所以阻力也沿机头反方向
  const dragAccel = -plane.dragCoefficient * state.speed;

  const accel = thrustAccel + dragAccel;

  // 积分：v += a × dt
  state.speed += accel * dt;

  // 不允许速度变成负数（那意味着飞机在倒着飞）
  if (state.speed < 0) state.speed = 0;

  // 沿机头方向推进
  const dirX = Math.cos(state.heading);
  const dirY = Math.sin(state.heading);
  state.position.x += dirX * state.speed * dt;
  state.position.y += dirY * state.speed * dt;
}
