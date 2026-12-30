import { CONFIG } from '../engine/config';
import { Vec2 } from '../engine/vec2';
import type { PlaneState } from '../engine/physics';
import type { Camera } from './camera';
import type { Mouse } from '../core/mouse';

/**
 * 飞机操控：把鼠标输入翻译成飞行操作。
 *
 * 【操控模型：鼠标 = 操纵杆，不是目标点】
 * 常见误解是"飞机朝鼠标位置飞过去"。那样飞机永远追着鼠标，
 * 感觉像在拖拽而不是在驾驶。
 *
 * 我们的模型：
 *   - 鼠标方向  → 飞机机头要转向的方向
 *   - 鼠标距离  → 节流阀开度（推力大小）
 *   - 转向有最大角速度 → 甩鼠标太快时飞机跟不上，产生"重量感"
 *
 * 这样鼠标远 = 猛加油门 + 强行转向，正是飞行游戏的核心操作循环。
 */

/** 操控产生的状态 */
export interface ControlResult {
  /** 本帧的实际角速度（rad/s），用于计算 G 值 */
  turnRate: number;
  /** 是否正在紧急加速 */
  boosting: boolean;
  /** 紧急加速剩余时间 */
  boostRemaining: number;
  /** 紧急加速冷却剩余时间 */
  boostCooldown: number;
}

/** 操控器的可变状态 */
export class PlaneController {
  /** 紧急加速剩余时间 */
  private boostRemaining = 0;
  /** 紧急加速冷却剩余时间 */
  private boostCooldown = 0;
  /** 上一帧的目标朝向，用于计算实际角速度 */
  private lastHeading = 0;

  constructor(private readonly state: PlaneState) {
    this.lastHeading = state.heading;
  }

  /**
   * 每帧更新操控。
   *
   * @param mouse      鼠标状态（画布内坐标）
   * @param camera     摄像机（用于把鼠标屏幕坐标转成世界坐标）
   * @param dt         距上一帧的秒数
   */
  update(mouse: Mouse, camera: Camera, dt: number): ControlResult {
    // ── 1. 把鼠标屏幕坐标转成世界坐标 ──
    const mouseWorld = camera.toWorld(
      mouse.position.x,
      mouse.position.y,
      new Vec2(),
    );

    // ── 2. 鼠标相对飞机的偏移 ──
    const offsetX = mouseWorld.x - this.state.position.x;
    const offsetY = mouseWorld.y - this.state.position.y;
    const distance = Math.hypot(offsetX, offsetY);

    // ── 3. 节流阀：距离映射到 0~1 ──
    // 死区内为 0，避免飞机在鼠标附近时抖动。
    // 超出满油门距离后仍保持 1（不能超过 100%，除了紧急加速）。
    let throttle = 0;
    if (distance > CONFIG.plane.throttleDeadzone) {
      const usable = distance - CONFIG.plane.throttleDeadzone;
      const span =
        CONFIG.plane.fullThrottleDistance - CONFIG.plane.throttleDeadzone;
      throttle = Math.min(1, usable / span);
    }

    // ── 4. 紧急加速 ──
    // 按住左键触发，但有持续时间和冷却限制。
    // 冷却期间节流阀被限制在更低的上限，防止玩家无脑狂按。
    let boosting = false;
    if (mouse.leftDown && this.boostCooldown <= 0 && this.boostRemaining <= 0) {
      this.boostRemaining = CONFIG.boost.maxDuration;
    }
    if (this.boostRemaining > 0) {
      this.boostRemaining = Math.max(0, this.boostRemaining - dt);
      boosting = true;
      throttle *= CONFIG.boost.multiplier; // 110%
    } else if (this.boostCooldown > 0) {
      this.boostCooldown = Math.max(0, this.boostCooldown - dt);
      throttle = Math.min(throttle, CONFIG.boost.cooldownThrottleCap);
    } else if (mouse.leftDown) {
      // 刚用完正在冷却
      this.boostCooldown = CONFIG.boost.cooldown;
    }

    this.state.throttle = throttle;

    // ── 5. 转向 ──
    // 目标朝向 = 鼠标相对飞机的方向。
    // 距离太近时角度不稳定（鼠标正好压在飞机上），此时不转向。
    let turnRate = 0;
    if (distance > CONFIG.plane.throttleDeadzone) {
      const targetHeading = Math.atan2(offsetY, offsetX);
      const diff = Vec2.normalizeAngle(targetHeading - this.state.heading);

      // 最大角速度限制：飞机转向需要时间
      const maxTurn = CONFIG.plane.turnRate * dt;
      const applied = Math.max(-maxTurn, Math.min(maxTurn, diff));
      this.state.heading += applied;

      // 实际角速度 = 本帧转过的角度 / dt
      turnRate = applied / dt;
    }

    this.lastHeading = this.state.heading;

    return {
      turnRate,
      boosting,
      boostRemaining: this.boostRemaining,
      boostCooldown: this.boostCooldown,
    };
  }

  /** 供外部重置（比如坠毁重生） */
  reset(): void {
    this.boostRemaining = 0;
    this.boostCooldown = 0;
  }
}
