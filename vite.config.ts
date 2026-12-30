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
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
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

/**
 * Dev-only CORS proxy middleware (`/__dev_proxy?url=...`) so local browser testing
 * on `127.0.0.1:5173` can fetch third-party OPDS feeds and download EPUB/MOBI/PDF files
 * just like the Tauri desktop native HTTP client. Never included in production builds.
 */
function devCorsProxyPlugin(): Plugin {
  return {
    name: 'echoshelf-dev-cors-proxy',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__dev_proxy', async (req, res) => {
        try {
          const parsed = new URL(req.url || '/', 'http://127.0.0.1');
          const target = parsed.searchParams.get('url') || '';
          if (!/^https?:\/\//i.test(target)) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'text/plain; charset=utf-8');
            res.end('Missing or invalid target url');
            return;
          }
          const forwardHeaders: Record<string, string> = {
            'User-Agent': 'EchoShelf-DevProxy/2.14',
          };
          for (const key of ['authorization', 'accept', 'content-type']) {
            const val = req.headers[key];
            if (typeof val === 'string' && val) forwardHeaders[key] = val;
          }
          const method = (req.method || 'GET').toUpperCase();
          let body: Buffer | undefined;
          if (method !== 'GET' && method !== 'HEAD') {
            const chunks: Buffer[] = [];
            for await (const chunk of req) {
              chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            }
            if (chunks.length > 0) body = Buffer.concat(chunks);
          }
          const upstream = await fetch(target, {
            method,
            headers: forwardHeaders,
            body: body ? new Uint8Array(body) : undefined,
            redirect: 'follow',
          });
          res.statusCode = upstream.status;
          const ct = upstream.headers.get('content-type');
          if (ct) res.setHeader('Content-Type', ct);
          res.setHeader('Access-Control-Allow-Origin', '*');
          const arr = Buffer.from(await upstream.arrayBuffer());
          res.end(arr);
        } catch (err) {
          res.statusCode = 502;
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.end(err instanceof Error ? err.message : String(err));
        }
      });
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
      devCorsProxyPlugin(),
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
          shortcuts: [
            {
              name: '继续听书 · Player',
              short_name: '听书',
              url: './?tab=player',
              icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: '导入书籍 · Import',
              short_name: '导入',
              url: './?tab=import',
              icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: '播客订阅 · Podcasts',
              short_name: '播客',
              url: './?tab=podcasts',
              icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: '专注音乐 · Music',
              short_name: '音乐',
              url: './?tab=music',
              icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
            },
          ],
          file_handlers: [
            {
              action: './',
              accept: {
                'application/epub+zip': ['.epub'],
                'text/plain': ['.txt', '.md'],
                'application/pdf': ['.pdf'],
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
                'audio/mpeg': ['.mp3'],
                'audio/mp4': ['.m4b', '.m4a'],
                'audio/wav': ['.wav'],
                'audio/ogg': ['.ogg'],
                'audio/flac': ['.flac'],
              },
            },
          ],
          share_target: {
            action: './',
            method: 'GET',
            params: {
              title: 'share_title',
              text: 'share_text',
              url: 'share_url',
            },
          },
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
          // The PDF engine (~444KB), its worker (~1.27MB), and the synced life-guide book
          // (~2.4MB) are loaded on demand so first visit stays fast; runtime rules below
          // cache them for offline reading/import afterwards.
          globIgnores: [
            '**/pdf-engine-*.js',
            '**/pdf.worker.min-*.mjs',
            '**/books/how-to-live-better.json',
          ],
          runtimeCaching: [
            {
              urlPattern: /\/books\/how-to-live-better\.json(\?.*)?$/i,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'life-guide-book-cache',
                expiration: { maxEntries: 2, maxAgeSeconds: 60 * 60 * 24 * 30 },
              },
            },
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
            if (id.includes('/src/i18n/en.ts')) {
              return 'i18n-en';
            }
            if (id.includes('/src/i18n/locales.ts')) {
              return 'i18n-extra';
            }
            if (id.includes('/src/i18n/zh.ts')) {
              return 'i18n-zh';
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
