import { CONFIG } from '../engine/config';

/**
 * 地形区块：无限地图的基本单位。
 *
 * 【无限地图怎么做的】
 * 世界是一个无限延伸的平面，把它切成边长 chunkSize 的正方形区块。
 * 每个区块的坐标是整数 (cx, cy)，我们用坐标**哈希**决定这个区块里
 * 有什么地形。同一个坐标永远算出同样的结果 —— 所以你飞出去再飞回来，
 * 看到的山还是那座山，不需要存任何数据。
 *
 * 只保留摄像机附近的区块，视野外的就丢弃。这就是"无限"的实现：
 * 不是地图真的无限大，而是地图用不完。
 */
export interface Chunk {
  cx: number;
  cy: number;
  /** 区块内的地形元素 */
  features: Feature[];
}

/** 地形元素类型 */
export type FeatureType = 'mountain' | 'lake' | 'forest' | 'town';

/** 一个地形元素（相对区块原点的偏移） */
export interface Feature {
  type: FeatureType;
  /** 相对区块左上的偏移 */
  dx: number;
  dy: number;
  /** 尺寸（山/湖的半径，森林/城镇的规模） */
  size: number;
  /** 随机种子，决定外观细节 */
  seed: number;
}

/**
 * 坐标哈希 → 伪随机数。
 *
 * 用 sin 做经典哈希，配合大坐标有精度问题，
 * 这里用整数位运算（imul + xor）混合，更稳定。
 */
function hash2(cx: number, cy: number, salt: number): number {
  let h = (cx * 374761393 + cy * 668265263 + salt * 1442695041) | 0;
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177) | 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296; // 归一化到 0~1
}

/** 伪随机数生成器（由种子驱动的确定性序列） */
class Rng {
  private state: number;
  constructor(seed: number) {
    this.state = seed >>> 0 || 1;
  }
  next(): number {
    // xorshift32
    let x = this.state;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.state = x >>> 0;
    return this.state / 4294967296;
  }
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }
  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1));
  }
}

/**
 * 生成一个区块的地形。
 *
 * 这里是"程序化生成"的核心：完全由坐标决定，不依赖任何外部数据，
 * 所以内存占用极小（一个区块几 KB），却能撑起无限大的世界。
 */
function generateChunk(cx: number, cy: number): Chunk {
  const size = CONFIG.world.chunkSize;
  const features: Feature[] = [];
  const rng = new Rng(hash2(cx, cy, 1) * 4294967296);

  // 每个区块放 1~3 个地形元素
  const count = rng.int(1, 3);

  for (let i = 0; i < count; i++) {
    const r = rng.next();
    let type: FeatureType;
    if (r < 0.3) type = 'mountain';
    else if (r < 0.5) type = 'lake';
    else if (r < 0.8) type = 'forest';
    else type = 'town';

    features.push({
      type,
      dx: rng.range(100, size - 100),
      dy: rng.range(100, size - 100),
      size:
        type === 'mountain'
          ? rng.range(70, 150)
          : type === 'lake'
            ? rng.range(60, 120)
            : rng.range(40, 90),
      seed: Math.floor(rng.next() * 100000),
    });
  }

  return { cx, cy, features };
}

/**
 * 区块管理器：按需生成、缓存、卸载。
 */
export class World {
  private readonly chunks = new Map<string, Chunk>();

  /** 区块缓存上限，防止长时间飞行后内存无限增长 */
  private static readonly MAX_CACHED = 200;

  private static key(cx: number, cy: number): string {
    return `${cx},${cy}`;
  }

  /** 取区块，不存在则生成 */
  get(cx: number, cy: number): Chunk {
    const k = World.key(cx, cy);
    let chunk = this.chunks.get(k);
    if (!chunk) {
      chunk = generateChunk(cx, cy);
      this.chunks.set(k, chunk);

      // 超出上限时，删掉最早加入的一个（Map 保持插入顺序）
      if (this.chunks.size > World.MAX_CACHED) {
        const oldest = this.chunks.keys().next();
        if (!oldest.done) this.chunks.delete(oldest.value);
      }
    }
    return chunk;
  }

  /**
   * 更新要加载的区块集合。
   * @param centerX 摄像机中心的世界坐标
   * @param centerY
   * @param viewRadius 视野半径（像素）
   */
  update(centerX: number, centerY: number, viewRadius: number): void {
    const size = CONFIG.world.chunkSize;
    const margin = CONFIG.world.loadMargin;

    const halfSpan = Math.ceil(viewRadius / size) + margin;
    const baseCx = Math.floor(centerX / size);
    const baseCy = Math.floor(centerY / size);

    const needed = new Set<string>();

    for (let dy = -halfSpan; dy <= halfSpan; dy++) {
      for (let dx = -halfSpan; dx <= halfSpan; dx++) {
        const cx = baseCx + dx;
        const cy = baseCy + dy;
        needed.add(World.key(cx, cy));
        this.get(cx, cy); // 确保已生成
      }
    }

    // 卸载不再需要的区块
    for (const k of [...this.chunks.keys()]) {
      if (!needed.has(k)) this.chunks.delete(k);
    }
  }

  /** 视口内所有区块的地形元素（世界坐标） */
  visibleFeatures(
    centerX: number,
    centerY: number,
    viewRadius: number,
  ): { x: number; y: number; feature: Feature }[] {
    const size = CONFIG.world.chunkSize;
    const halfSpan = Math.ceil(viewRadius / size) + 1;
    const baseCx = Math.floor(centerX / size);
    const baseCy = Math.floor(centerY / size);
    const out: { x: number; y: number; feature: Feature }[] = [];

    for (let dy = -halfSpan; dy <= halfSpan; dy++) {
      for (let dx = -halfSpan; dx <= halfSpan; dx++) {
        const chunk = this.get(baseCx + dx, baseCy + dy);
        const originX = chunk.cx * size;
        const originY = chunk.cy * size;
        for (const f of chunk.features) {
          out.push({ x: originX + f.dx, y: originY + f.dy, feature: f });
        }
      }
    }
    return out;
  }
}
