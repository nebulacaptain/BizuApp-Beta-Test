import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(({command}) => {
  let pkgVersion = '1.0.0';
  try {
    const pkgRaw = fs.readFileSync(path.resolve(import.meta.dirname, 'package.json'), 'utf8');
    const parsed = JSON.parse(pkgRaw) as {version?: string};
    if (parsed.version) pkgVersion = parsed.version;
  } catch {
    // keep default
  }
  const githubRepo = (process.env.VITE_GITHUB_REPO || 'nebulacaptain/BizuApp-Beta-Test').trim();
  const commitSha = (process.env.GITHUB_SHA || '').slice(0, 8);
  const runNum = (process.env.GITHUB_RUN_NUMBER || '').trim();
  const buildId =
    command === 'build'
      ? runNum
        ? `${pkgVersion}-r${runNum}${commitSha ? `-${commitSha}` : ''}`
        : `${pkgVersion}-${Date.now()}`
      : 'dev';
  const releasedAt = new Date().toISOString();

  return {
    define: {
      __BIZU_BUILD_ID__: JSON.stringify(buildId),
      __BIZU_APP_VERSION__: JSON.stringify(pkgVersion),
      __BIZU_GITHUB_REPO__: JSON.stringify(githubRepo),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        devOptions: {
          // vite-plugin-pwa's dev SW bootstrap sends an HMR event via import.meta.hot.send,
          // which throws when Vite HMR is disabled (DISABLE_HMR=true).
          enabled: process.env.DISABLE_HMR !== 'true',
        },
        includeAssets: ['icon.svg', 'apple-touch-icon.png'],
        manifest: {
          id: '/',
          name: 'POS & Data',
          short_name: 'POS & Data',
          description:
            'POS & Data: punto de venta, control de turnos, comandas, inventario, gastos y sincronización PC/Android/iOS.',
          theme_color: '#141415',
          background_color: '#141415',
          display: 'standalone',
          scope: '/',
          start_url: '/',
          orientation: 'any',
          icons: [
            {
              src: 'pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
          globIgnores: ['**/*.zip', 'version.json'],
          navigateFallbackDenylist: [/^\/api/, /^\/__/, /^\/version\.json/],
          runtimeCaching: [
            {
              urlPattern: /\/version\.json(\?.*)?$/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/(firestore|identitytoolkit|securetoken)\.googleapis\.com\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-static-cache',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
              },
            },
          ],
        },
      }),
      // Writes dist/version.json with the exact buildId so Web, Android APK & Windows EXE can detect updates cleanly
      {
        name: 'stamp-bizu-version-manifest',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(import.meta.dirname, 'dist');
          if (fs.existsSync(distDir)) {
            fs.writeFileSync(
              path.resolve(distDir, 'version.json'),
              JSON.stringify(
                {
                  version: pkgVersion,
                  buildId,
                  commitSha: commitSha || undefined,
                  releasedAt,
                  repo: githubRepo,
                },
                null,
                2,
              ),
              'utf8',
            );
          }
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    build: {
      target: 'es2020',
      chunkSizeWarningLimit: 700,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) {
              return 'vendor-react';
            }
            if (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase')) {
              return 'vendor-firebase';
            }
            if (id.includes('node_modules/lucide-react')) {
              return 'vendor-icons';
            }
            if (
              id.includes('node_modules/read-excel-file') ||
              id.includes('node_modules/write-excel-file') ||
              id.includes('node_modules/fflate') ||
              id.includes('node_modules/saxen')
            ) {
              return 'vendor-excel';
            }
            if (id.includes('node_modules/qrcode')) {
              return 'vendor-qrcode';
            }
            return undefined;
          },
        },
      },
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
