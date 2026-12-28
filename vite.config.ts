import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * Content-Security-Policy for the hosted Web / PWA build (GitHub Pages). Tauri injects
 * its own stricter policy from tauri.conf.json, so this meta tag is skipped when the
 * Tauri CLI drives the build (TAURI_ENV_PLATFORM is set in that environment).
 */
const WEB_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https: http:",
  "media-src 'self' blob: data: https: http:",
  "font-src 'self' data:",
  "connect-src 'self' https: http: ws: wss:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

function webCspPlugin(): Plugin {
  return {
    name: 'echoshelf-web-csp',
    apply: (_config, env) => env.command === 'build' && !process.env.TAURI_ENV_PLATFORM,
    transformIndexHtml(html) {
      return {
        html,
        tags: [
          {
            tag: 'meta',
            attrs: { 'http-equiv': 'Content-Security-Policy', content: WEB_CSP },
            injectTo: 'head-prepend',
          },
        ],
      };
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'VITE_');
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      webCspPlugin(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'favicon.svg',
          'icons/icon.svg',
          'icons/icon-192.png',
          'icons/icon-512.png',
          'icons/icon-maskable-512.png',
          'icons/apple-touch-icon.png',
        ],
        manifest: {
          id: './',
          name: 'EchoShelf · 回声',
          short_name: 'EchoShelf',
          description:
            '开源 AI 有声阅读工作台 · 让每一本书，都被听见。Every book deserves a voice.',
          theme_color: '#4F46E5',
          background_color: '#F7F3EB',
          display: 'standalone',
          orientation: 'portrait-primary',
          start_url: './',
          scope: './',
          lang: 'zh-CN',
          categories: ['books', 'entertainment', 'education'],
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
              src: 'icons/icon-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: 'icons/icon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any',
            },
          ],
        },
        workbox: {
          // `mjs` is required for pdfjs's worker (pdf.worker.min-*.mjs).
          globPatterns: ['**/*.{js,css,html,svg,png,woff2,mjs}'],
          // The PDF engine (~444KB) and its worker (~1.27MB) are only loaded when a user
          // imports a PDF. Keeping them out of the install-time precache saves ~1.7MB on
          // first visit; the runtime rules below cache them on first use so PDF import
          // still works offline afterwards.
          globIgnores: ['**/pdf-engine-*.js', '**/pdf.worker.min-*.mjs'],
          runtimeCaching: [
            {
              urlPattern: /\/assets\/pdf-engine-.*\.js$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'pdf-engine-cache',
                expiration: { maxEntries: 4, maxAgeSeconds: 60 * 60 * 24 * 30 },
              },
            },
            {
              urlPattern: /\/assets\/pdf\.worker\.min-.*\.mjs$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'pdf-worker-cache',
                expiration: { maxEntries: 4, maxAgeSeconds: 60 * 60 * 24 * 30 },
              },
            },
            {
              urlPattern: /^https:\/\/librivox\.org\/api\/.*/i,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'librivox-api-cache',
                expiration: {
                  maxEntries: 50,
                  maxAgeSeconds: 60 * 60 * 24,
                },
              },
            },
          ],
        },
      }),
    ],
    build: {
      chunkSizeWarningLimit: 800,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/react-dom') || id.includes('node_modules/react/')) {
              return 'react-vendor';
            }
            if (id.includes('node_modules/lucide-react')) {
              return 'lucide-icons';
            }
            if (id.includes('node_modules/jszip')) {
              return 'epub-zip';
            }
            if (id.includes('node_modules/pdfjs-dist')) {
              return 'pdf-engine';
            }
          },
        },
      },
    },
    server: {
      port: 5173,
      // Localhost-only by default; set VITE_HOST=true (or a host/IP) for LAN device testing.
      host: env.VITE_HOST || 'localhost',
    },
  };
});
