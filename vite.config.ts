import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      output: {
        // 保留许可文件的稳定地址，其他资源沿用 Vite 的哈希命名。
        assetFileNames: (asset) => asset.name === 'LICENSE' ? 'LICENSE' : 'assets/[name]-[hash][extname]',
      },
    },
  },
  plugins: [react()],
});
