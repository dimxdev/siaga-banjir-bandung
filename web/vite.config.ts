import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Di GitHub Pages situs berada di /siaga-banjir-bandung/ (begitu juga saat `vite preview`), saat dev di /.
// Salinan untuk Cloudflare Pages dibangun dengan BASE_SITUS=/ karena di sana situs berada di akar domain.
export default defineConfig(({ command, isPreview }) => ({
  base: process.env.BASE_SITUS ?? (command === 'build' || isPreview ? '/siaga-banjir-bandung/' : '/'),
  plugins: [react(), tailwindcss()],
  build: { target: 'es2022', chunkSizeWarningLimit: 1400 },
}))
