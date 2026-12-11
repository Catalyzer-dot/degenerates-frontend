import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  base: process.env.VITE_BASE_PATH || '/',
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@components': path.resolve(__dirname, './src/components'),
      '@services': path.resolve(__dirname, './src/services'),
    },
  },
  server: {
    port: 5174,
    strictPort: true,
    proxy: {
      // 当显式设置 VITE_API_URL=（空字符串）请求相对路径时使用，代理到本地 Rust 后端默认端口 8080。
      // 未设置 VITE_API_URL 时，本地开发默认会直连 https://degenerates.site。
      '/api': 'http://localhost:8080',
      '/data': 'http://localhost:8080',
    },
  },
  build: {
    target: 'es2015',
    minify: 'esbuild',
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom'],
          'vendor-icons': ['lucide-react'],
        },
        chunkFileNames: 'assets/[name]-[hash].js',
        entryFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash].[ext]',
      },
    },
  },
})
