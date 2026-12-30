/**
 * 把 7-ZQ 的头像转成 base64 常量，生成 TypeScript 模块。
 *
 * 【为什么这样做】
 * 头像是运行时用 new Image() 加载的 URL，不在 HTML 里 ——
 * 所以 HTML 内联脚本碰不到它。而单文件版用 file:// 打开时，
 * 绝对路径会解析到磁盘根目录，相对路径虽然正确但仍然需要额外文件。
 *
 * 最干净的办法：构建期转成常量，代码直接用 data URI。
 * 这样单文件版与普通版都零外部请求。
 */
import { readFileSync, writeFileSync } from 'node:fs';

const SRC = 'public/zq-face.png';
const OUT = 'src/game/bossface.ts';

const base64 = readFileSync(SRC).toString('base64');
const dataUri = `data:image/png;base64,${base64}`;

const content = `/**
 * 7-ZQ 驾驶员的头像（构建期内联）。
 *
 * 【为什么内联而不是运行时加载】
 * 单文件版（npm run build:single）用 file:// 打开时，
 * 任何外部图片引用都会失败（绝对路径解析到磁盘根，相对路径需要额外文件）。
 * 构建期转成 data URI 后，两种构建方式都零外部请求。
 *
 * 本文件由 scripts/gen-face-asset.mjs 生成，请勿手工编辑。
 * 修改原图后重新运行：node scripts/gen-face-asset.mjs
 */

/** 头像的 data URI（PNG, base64） */
export const BOSS_FACE_DATA_URI =
  '${dataUri}';
`;

writeFileSync(OUT, content);
console.log(
  `[gen-face-asset] 已生成 ${OUT}（${Math.round(base64.length / 1024)}KB base64）`,
);
