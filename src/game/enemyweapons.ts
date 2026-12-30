import { CONFIG } from '../engine/config';
import { Vec2 } from '../engine/vec2';
import { computeLeadPoint } from './bullet';
import { BOSS_KIND, WINGMAN_KIND, type EnemyAircraft } from './enemy';

/**
 * 敌机武器系统：机炮 + 导弹。
 *
 * 【与玩家武器的差异】
 * - 玩家机枪：无限续航（受弹药限制）、高射速、散布小
 * - 敌机机炮：射速低、有射程限制、**会算提前量瞄准玩家**
 * - 敌机导弹：数量有限、发射后自动追踪、速度低于玩家子弹
 *
 * 【为什么敌机也会算提前量】
 * 如果敌机朝玩家当前位置直射，玩家稍微一转向就能躲掉，战斗毫无压力。
 * 敌机算提前量意味着玩家必须**主动改变运动方向**才能躲开，
 * 这才是真正的空战对抗 —— 双方都在预判对方的机动。
 */
export interface EnemyBullet {
  position: Vec2;
  prevX: number;
  prevY: number;
  speed: number;
  heading: number;
  life: number;
  damage: number;
}

/** 敌机导弹 */
export interface EnemyMissile {
  position: Vec2;
  velocity: Vec2;
  speed: number;
  heading: number;
  life: number;
  age: number;
  /** 是否已命中玩家 */
  hit: boolean;
  /** 命中后的消散时间 */
  hitFade: number;
  /** 尾迹采样点 */
  trail: Vec2[];
}

/** 敌机武器池 */
export class EnemyWeapons {
  readonly bullets: EnemyBullet[] = [];
  readonly missiles: EnemyMissile[] = [];

  /** 枪口闪光（按敌机索引） */
  readonly muzzleFlash = new Map<EnemyAircraft, number>();

  private readonly maxBullets = 400;
  private readonly maxMissiles = 20;

  /**
   * 敌机开火决策。
   *
   * @returns 本帧是否发射
   */
  tryFire(
    enemy: EnemyAircraft,
    playerPosition: Vec2,
    playerVelocity: Vec2,
    rng: () => number,
  ): boolean {
    if (enemy.disarmed) return false;
    if (enemy.gunCooldown > 0) return false;
    if (enemy.bullets <= 0) return false;

    const kind = enemy.isBoss ? BOSS_KIND : WINGMAN_KIND;

    // 距离检查
    const dx = playerPosition.x - enemy.position.x;
    const dy = playerPosition.y - enemy.position.y;
    const distance = Math.hypot(dx, dy);
    if (distance > kind.gunRange) return false;

    // 射界检查：不能打正后方（机炮在前方）
    const toPlayer = Math.atan2(dy, dx);
    const diff = Math.abs(Vec2.normalizeAngle(toPlayer - enemy.heading));
    if (diff > 1.2) return false; // 约 ±69°

    // ── 算提前量 ──
    // 敌机机炮弹速比玩家机枪慢，所以提前量更大 —— 这也是玩家被压制的原因
    const gunSpeed = CONFIG.gun.bulletSpeed * 0.72;
    const lead = computeLeadPoint(
      enemy.position,
      playerPosition,
      playerVelocity,
      gunSpeed,
      new Vec2(),
    );

    // 朝提前量点开火，并加入随机散布（不至于百发百中）
    const spread = (rng() - 0.5) * 0.05;
    const fireHeading =
      Math.atan2(lead.y - enemy.position.y, lead.x - enemy.position.x) + spread;

    // 枪口位置
    const muzzle = new Vec2(
      enemy.position.x + Math.cos(enemy.heading) * enemy.size * 0.72,
      enemy.position.y + Math.sin(enemy.heading) * enemy.size * 0.72,
    );

    if (this.bullets.length >= this.maxBullets) return false;

    this.bullets.push({
      position: muzzle,
      prevX: muzzle.x,
      prevY: muzzle.y,
      speed: gunSpeed,
      heading: fireHeading,
      life: 2.2,
      damage: kind.gunDamage,
    });

    enemy.gunCooldown = 1 / kind.gunFireRate;
    enemy.bullets--;
    this.muzzleFlash.set(enemy, 0.06);
    return true;
  }

  /**
   * 敌机发射导弹。
   *
   * @returns 是否成功发射
   */
  tryLaunchMissile(
    enemy: EnemyAircraft,
    playerPosition: Vec2,
    playerVelocity: Vec2,
  ): boolean {
    if (enemy.disarmed) return false;
    if (enemy.missileCooldown > 0) return false;
    if (enemy.missiles <= 0) return false;
    if (this.missiles.length >= this.maxMissiles) return false;

    const kind = enemy.isBoss ? BOSS_KIND : WINGMAN_KIND;

    const distance = Math.hypot(
      playerPosition.x - enemy.position.x,
      playerPosition.y - enemy.position.y,
    );
    // 太近不发射（没有反应时间就没意义）
    if (distance < 320) return false;

    const muzzle = new Vec2(
      enemy.position.x + Math.cos(enemy.heading) * enemy.size * 0.9,
      enemy.position.y + Math.sin(enemy.heading) * enemy.size * 0.9,
    );

    // 发射方向：朝着玩家的预测位置
    const lead = computeLeadPoint(
      enemy.position,
      playerPosition,
      playerVelocity,
      CONFIG.missile.cruiseSpeed,
      new Vec2(),
    );
    const heading = Math.atan2(lead.y - muzzle.y, lead.x - muzzle.x);

    this.missiles.push({
      position: muzzle,
      velocity: Vec2.fromAngle(heading, CONFIG.missile.launchSpeed * 0.8),
      speed: CONFIG.missile.launchSpeed * 0.8,
      heading,
      life: CONFIG.missile.lifetime,
      age: 0,
      hit: false,
      hitFade: 0,
      trail: [],
    });

    enemy.missiles--;
    // 冷却时间用机型自己的配置（僚机与 Boss 不同）
    enemy.missileCooldown = kind.missileCooldown;
    return true;
  }

  /**
   * 更新所有弹丸。
   *
   * @returns 本帧对玩家造成的总伤害
   */
  update(
    dt: number,
    playerPosition: Vec2,
    playerVelocity: Vec2,
    playerRadius: number,
  ): number {
    let damage = 0;
    // ── 子弹 ──
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.prevX = b.position.x;
      b.prevY = b.position.y;
      b.position.x += Math.cos(b.heading) * b.speed * dt;
      b.position.y += Math.sin(b.heading) * b.speed * dt;
      b.life -= dt;

      // 命中玩家？
      if (
        segmentHitsCircle(
          b.prevX,
          b.prevY,
          b.position.x,
          b.position.y,
          playerPosition.x,
          playerPosition.y,
          playerRadius,
        )
      ) {
        damage += b.damage;
        b.life = 0;
      }

      if (b.life <= 0) {
        const last = this.bullets.pop()!;
        if (i < this.bullets.length) this.bullets[i] = last;
      }
    }

    // ── 导弹 ──
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.age += dt;
      m.life -= dt;

      if (m.hit) {
        m.hitFade -= dt;
        continue;
      }

      // 助推加速
      if (m.age < CONFIG.missile.boostTime) {
        const t = m.age / CONFIG.missile.boostTime;
        m.speed =
          CONFIG.missile.launchSpeed * 0.8 +
          (CONFIG.missile.cruiseSpeed * 0.8 -
            CONFIG.missile.launchSpeed * 0.8) *
            t;
      } else {
        m.speed = CONFIG.missile.cruiseSpeed * 0.8;
      }

      // ── 追踪制导（简化版比例导引）──
      // 敌机导弹只需要"咬住"玩家，不需要玩家导弹那种精确拦截。
      const losX = playerPosition.x - m.position.x;
      const losY = playerPosition.y - m.position.y;
      const r = Math.hypot(losX, losY);
      if (r > 1) {
        const dvx = playerVelocity.x - m.velocity.x;
        const dvy = playerVelocity.y - m.velocity.y;
        const losRate = (losX * dvy - losY * dvx) / (r * r);
        const turnRate = CONFIG.missile.navigationConstant * losRate;
        const maxTurn = CONFIG.missile.turnRate;
        m.heading += Math.max(-maxTurn, Math.min(maxTurn, turnRate)) * dt;
      }

      m.velocity.set(
        Math.cos(m.heading) * m.speed,
        Math.sin(m.heading) * m.speed,
      );
      m.position.x += m.velocity.x * dt;
      m.position.y += m.velocity.y * dt;

      m.trail.push(m.position.clone());
      if (m.trail.length > 18) m.trail.shift();

      // 命中玩家
      const dx = playerPosition.x - m.position.x;
      const dy = playerPosition.y - m.position.y;
      if (dx * dx + dy * dy < playerRadius * playerRadius) {
        m.hit = true;
        m.hitFade = 0.3;
        damage += CONFIG.missile.enemyDamage;
      }

      if (m.life <= 0 || (m.hit && m.hitFade <= 0)) {
        this.missiles.splice(i, 1);
      }
    }

    // 枪口闪光衰减
    for (const [enemy, flash] of this.muzzleFlash) {
      const next = flash - dt;
      if (next <= 0) this.muzzleFlash.delete(enemy);
      else this.muzzleFlash.set(enemy, next);
    }

    return damage;
  }

  /** 清除全部弹丸（关卡重置时用） */
  clear(): void {
    this.bullets.length = 0;
    this.missiles.length = 0;
    this.muzzleFlash.clear();
  }
}

/** 线段与圆的碰撞检测（与 bullet.ts 同款，避免重复依赖） */
function segmentHitsCircle(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  cx: number,
  cy: number,
  r: number,
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;

  if (lenSq < 1e-9) {
    const px = cx - x1;
    const py = cy - y1;
    return px * px + py * py <= r * r;
  }

  let t = ((cx - x1) * dx + (cy - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));

  const nx = x1 + t * dx;
  const ny = y1 + t * dy;
  const distX = cx - nx;
  const distY = cy - ny;

  return distX * distX + distY * distY <= r * r;
}
