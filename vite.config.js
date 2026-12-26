import { defineConfig } from 'vite'
export default defineConfig({
  base: './',
  server: { port: 5218, strictPort: true },
  optimizeDeps: { include: ['three', '@fiu/virtual-campus', '@fiu/virtual-campus/navigation'] },
})
