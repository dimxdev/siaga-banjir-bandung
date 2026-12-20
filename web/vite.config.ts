import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Di GitHub Pages situs berada di /siaga-banjir-bandung/, saat dev di /.
export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/siaga-banjir-bandung/' : '/',
  plugins: [react(), tailwindcss()],
  build: { target: 'es2022', chunkSizeWarningLimit: 1400 },
}))
