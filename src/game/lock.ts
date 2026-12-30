import { CONFIG } from '../engine/config';
import { Vec2 } from '../engine/vec2';
import type { AimableTarget } from './targettype';

/**
 * 导弹锁定系统。
 *
 * 【锁定流程】
 * 1. 按 S 进入扫描模式（准星变为锁定框）
 * 2. 保持机头对准某个目标，且相对角度在容差范围内
 * 3. 持续 LOCK_TIME 秒 → 锁定完成
 * 4. 按 F 发射导弹
 *
 * 【关键：锁定进度会回退】
 * 如果目标跑出容差范围，锁定进度不是"暂停"而是"倒退"。
 * 真实导弹锁定也是这样——你得一直盯着目标。
 * 如果只是暂停，玩家可以先乱晃再慢慢回来锁定，太容易了。
 */
export type LockState =
  | 'idle' // 未开启扫描
  | 'scanning' // 扫描中，尚未锁定
  | 'locked' // 锁定完成
  | 'firing'; // 已发射

export interface LockInfo {
  /** 当前状态 */
  state: LockState;
  /** 正在锁定的目标（锁定中或已锁定时有效） */
  target: AimableTarget | null;
  /** 锁定进度 0~1 */
  progress: number;
  /** 扫描模式是否开启 */
  scanning: boolean;
}

export class LockSystem {
  /** 是否处于扫描模式 */
  scanning = false;
  /** 当前锁定目标 */
  target: AimableTarget | null = null;
  /** 锁定进度 0~1 */
  progress = 0;
  /** 已锁定（进度满） */
  locked = false;

  update(dt: number, targets: readonly AimableTarget[]): void {
    if (!this.scanning) {
      // 退出扫描 → 清空锁定状态
      this.target = null;
      this.progress = 0;
      this.locked = false;
      return;
    }

    // 已锁定：只要目标还活着就保持锁定
    if (this.locked) {
      if (!this.target || this.target.destroyed || this.target.hp <= 0) {
        this.locked = false;
        this.progress = 0;
        this.target = null;
      }
      return;
    }

    // 寻找当前瞄准的目标
    const aimed = this.findAimedTarget(targets);
    this.target = aimed;

    if (!aimed) {
      // 目标丢失 → 进度倒退
      this.progress = Math.max(0, this.progress - dt / CONFIG.missile.lockTime);
      return;
    }

    // 持续瞄准 → 进度前进
    this.progress += dt / CONFIG.missile.lockTime;
    if (this.progress >= 1) {
      this.progress = 1;
      this.locked = true;
    }
  }

  /**
   * 找出正在瞄准的目标。
   *
   * 【用准星方向而不是机头方向】
   * 早期版本用机头朝向做判定，但机头有转向延迟（最大 3.6 rad/s），
   * 玩家把准星移到目标上时，机头还没转过来 → 明明瞄着却锁不上。
   *
   * 统一用准星方向后：
   *   - 瞄准辅助（黄圈）和锁定框指向同一个目标，玩家不会困惑
   *   - 符合直觉："我看到准星对着谁，就能锁定谁"
   *
   * 判定条件：相对角度在 lockAngle 内，且距离在 lockRange 内。
   * 若有多个满足，选角度最小的（最正对的那个）。
   */
  findAimedTarget(targets: readonly AimableTarget[]): AimableTarget | null {
    // 注意：这里用的是"机头朝向"而不是准星位置 ——
    // 导弹从机头发射，锁定的是机头指向的目标。
    // （准星已经通过鼠标控制机头朝向，两者实际重合）
    let best: AimableTarget | null = null;
    let bestAngle: number = CONFIG.missile.lockAngle;

    // 由调用方设置当前瞄准方向
    const aimDir = this.aimDirection;

    for (const t of targets) {
      if (t.destroyed || t.hp <= 0) continue;

      const dx = t.position.x - this.origin.x;
      const dy = t.position.y - this.origin.y;
      const dist = Math.hypot(dx, dy);
      if (dist > CONFIG.missile.lockRange || dist < 1) continue;

      const angle = Math.atan2(dy, dx);
      const diff = Math.abs(Vec2.normalizeAngle(angle - aimDir));
      if (diff < bestAngle) {
        bestAngle = diff;
        best = t;
      }
    }

    return best;
  }

  /** 玩家位置（由 Game 每帧设置） */
  origin = new Vec2();
  /** 瞄准方向（由 Game 每帧设置） */
  aimDirection = 0;

  /** 开启/关闭扫描模式 */
  toggleScanning(): void {
    this.scanning = !this.scanning;
    if (!this.scanning) {
      this.target = null;
      this.progress = 0;
      this.locked = false;
    }
  }

  /** 发射后重置锁定（下一发需要重新锁定） */
  onFired(): void {
    this.progress = 0;
    this.locked = false;
    this.target = null;
  }

  /** 获取当前状态信息（供 UI 显示） */
  get info(): LockInfo {
    return {
      state: !this.scanning ? 'idle' : this.locked ? 'locked' : 'scanning',
      target: this.target,
      progress: this.progress,
      scanning: this.scanning,
    };
  }
}
