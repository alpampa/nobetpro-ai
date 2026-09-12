import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

// Sürüm damgası: kullanıcı arayüzde hangi derlemeyi gördüğünü doğrulayabilsin
export default defineConfig({
  plugins: [react()],
  define: {
    __BUILD_STAMP__: JSON.stringify(new Date().toISOString()),
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom'],
          xlsx: ['xlsx'],
          icons: ['lucide-react'],
        },
      },
    },
  },
});
