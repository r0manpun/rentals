import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig(({ mode }) => ({
  base: './',
  // "npm run build:demo" makes one self-contained HTML file with sample data.
  plugins: [react(), tailwind(), ...(mode === 'demo' ? [viteSingleFile()] : [VitePWA({
    registerType: 'autoUpdate',
    includeAssets: ['icon-192.png'],
    manifest: { name: 'Rental Manager', short_name: 'Rentals', display: 'standalone', theme_color: '#0f766e', background_color: '#f4f6f8', start_url: './',
      icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }] },
    workbox: { maximumFileSizeToCacheInBytes: 4_000_000 }, // app shell only: tenant data is never cached
  })])],
  build: mode === 'demo' ? { outDir: 'dist-demo', copyPublicDir: false } : {},
}))
