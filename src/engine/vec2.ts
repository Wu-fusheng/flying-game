/**
 * 二维向量。
 *
 * 约定：x 向右为正，y 向下为正（屏幕坐标系）。
 * 所有"角度"单位统一为弧度（radian），方向向量统一是单位长度。
 *
 * 【为什么用可变对象】
 * 游戏循环每秒执行约 60 次物理计算。如果每次运算都 new 一个新对象，
 * 会产生大量临时垃圾，触发 GC（垃圾回收）导致偶发卡顿 —— 这是网页游戏
 * 掉帧的常见原因。所以这里原地修改（v.x += ...），不追求"函数式无副作用"。
 */
export class Vec2 {
  constructor(
    public x = 0,
    public y = 0,
  ) {}

  /** 复制一份（需要保留原值时用） */
  clone(): Vec2 {
    return new Vec2(this.x, this.y);
  }

  /** 原地设置 */
  set(x: number, y: number): this {
    this.x = x;
    this.y = y;
    return this;
  }

  /** 原地加上另一个向量 */
  add(v: Vec2): this {
    this.x += v.x;
    this.y += v.y;
    return this;
  }

  /** 原地乘以标量 */
  scale(s: number): this {
    this.x *= s;
    this.y *= s;
    return this;
  }

  /** 向量的长度（模） */
  length(): number {
    return Math.hypot(this.x, this.y);
  }

  /** 向量的平方长度 —— 比较距离时用它，省掉开方 */
  lengthSq(): number {
    return this.x * this.x + this.y * this.y;
  }

  /** 两点之间的距离 */
  static distance(a: Vec2, b: Vec2): number {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  /**
   * 单位化：把向量长度变成 1，方向不变。
   * 零向量无法单位化，此时返回原样（避免除以零产生 NaN）。
   */
  normalize(): this {
    const len = this.length();
    if (len > 1e-9) {
      this.x /= len;
      this.y /= len;
    }
    return this;
  }

  /** 两点之间的夹角（弧度，范围 -π 到 π） */
  static angleBetween(from: Vec2, to: Vec2): number {
    return Math.atan2(to.y - from.y, to.x - from.x);
  }

  /** 把角度差归一化到 -π ~ π */
  /**
   * 为什么需要这个？
   * 假设目标方向在 170°，当前方向在 -170°，实际只差 20°，
   * 但直接相减会得到 340°，程序会认为要转 340°（其实转 -20° 就对了）。
   * 归一化后永远取"最短路径"。
   */
  static normalizeAngle(angle: number): number {
    let a = angle;
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  /** 从角度构造单位向量 */
  static fromAngle(angle: number, radius = 1): Vec2 {
    return new Vec2(Math.cos(angle) * radius, Math.sin(angle) * radius);
  }
}
