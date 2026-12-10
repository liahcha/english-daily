import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'node:path';

export default defineConfig(({ mode }) => {
  const base = process.env.VITE_BASE_PATH ?? (mode === 'production' ? '/english-daily/' : '/');

  return {
    base,
    resolve: {
      alias: {
        '@routine/core': path.resolve(__dirname, '../../packages/core/src/index.ts'),
        '@routine/ui': path.resolve(__dirname, '../../packages/ui/src/index.ts'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('firebase')) return 'vendor-firebase';
            if (id.includes('node_modules/react') || id.includes('react-router')) {
              return 'vendor-react';
            }
            if (
              id.includes('dexie') ||
              id.includes('zustand') ||
              id.includes('@tanstack') ||
              id.includes('zod')
            ) {
              return 'vendor-data';
            }
            return undefined;
          },
        },
      },
    },
    plugins: [
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'icons/apple-touch-icon.png',
          'icons/icon-192.png',
          'icons/icon-512.png',
          'icons/maskable-512.png',
          'icons/icon-192.svg',
          'icons/icon-512.svg',
        ],
        manifest: {
          name: 'English Daily',
          short_name: 'English Daily',
          description:
            '입이 트이는 영어(말하기) · 귀가 트이는 영어(청취) 매일 원문 스크립트·노트·퀴즈·주제별 표현 아카이브 PWA',
          start_url: './',
          scope: './',
          display: 'standalone',
          orientation: 'portrait-primary',
          background_color: '#EEF1F5',
          theme_color: '#EEF1F5',
          lang: 'ko',
          icons: [
            {
              src: 'icons/icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'icons/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'icons/maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: 'icons/icon-512.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,woff2,json}'],
          skipWaiting: true,
          clientsClaim: true,
          runtimeCaching: [
            {
              urlPattern: ({ url }) => url.pathname.includes('/data/contents/'),
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'english-daily-contents-v2',
                expiration: {
                  maxEntries: 30,
                  maxAgeSeconds: 14 * 24 * 60 * 60,
                },
              },
            },
          ],
        },
      }),
    ],
  };
});
