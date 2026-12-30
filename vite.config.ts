import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// 单文件模式：把 JS 和 CSS 全部内联进 HTML
//
// 为什么需要它？
//   浏览器的安全策略禁止 file:// 协议加载外部的 ES 模块和样式表
//   （origin 是 null，会被 CORS 拦截）。所以构建产物虽然路径正确，
//   双击打开仍然是黑屏。
//
//   把所有资源内联进 HTML 后，页面不再有跨域请求，
//   就能直接双击打开 —— 发给别人试玩时不需要对方装 Node.js。
//
// 两种构建方式：
//   npm run dev           开发服务器（改代码即时刷新，日常开发用这个）
//   npm run build         → dist/         常规产物（需要服务器托管）
//   npm run build:single  → dist-single/  单文件（双击即玩）
//
// 用 Vite 的 --mode 机制切换，不需要额外装 cross-env
// （Windows 的 cmd 不支持 POSIX 的 VAR=value 语法）。
export default defineConfig(({ mode }) => {
  const singleFile = mode === 'single';

  return {
    root: '.',
    // 相对 base：产物可部署在任意子路径下，不会因为绝对路径 /assets 找不到资源
    base: './',
    server: {
      port: 5173,
      // 部署时服务挂在 0.0.0.0，且请求经过反向代理（Host 头是域名而非 localhost）。
      // Vite 默认会做 host 校验并拒绝这类请求（"Blocked request. This host is not allowed"），
      // 所以这里放开监听地址与 host 校验。
      host: '0.0.0.0',
      allowedHosts: true,
    },
    preview: {
      port: 4173,
      host: '0.0.0.0',
      allowedHosts: true,
    },
    plugins: singleFile ? [viteSingleFile()] : [],
    build: {
      outDir: singleFile ? 'dist-single' : 'dist',
      // 单文件模式下所有资源要内联，不能再拆分成独立文件
      assetsInlineLimit: singleFile ? 100_000_000 : undefined,
      cssCodeSplit: !singleFile,
      rollupOptions: singleFile
        ? {
            output: {
              inlineDynamicImports: true,
            },
          }
        : undefined,
    },
  };
});
