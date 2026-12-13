import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import aitDevtools from '@apps-in-toss/devtools/unplugin';

export default defineConfig({
  plugins: [aitDevtools.vite(), react()],
  // 개발·테스트 서버를 127.0.0.1로 묶어요. (localhost 이름 해석이 없는 환경에서도 vitest가 뜨도록)
  server: { host: '127.0.0.1' },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
