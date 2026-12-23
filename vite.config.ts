import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

// Text recognition for ads that are pictures. Served with the app so nothing comes from another server.
const OCR_FILES: Record<string, string> = {
  'worker.min.js': 'tesseract.js/dist/worker.min.js',
  'tesseract-core-lstm.wasm.js': 'tesseract.js-core/tesseract-core-lstm.wasm.js',
  'tesseract-core-simd-lstm.wasm.js': 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  'tesseract-core-relaxedsimd-lstm.wasm.js': 'tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js',
  'eng.traineddata.gz': '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
};
const ocrFile = (name: string) => readFileSync(new URL(`node_modules/${OCR_FILES[name]}`, import.meta.url));
const ocr = (): Plugin => ({
  name: 'ocr-files',
  generateBundle() {
    for (const name of Object.keys(OCR_FILES)) this.emitFile({ type: 'asset', fileName: `ocr/${name}`, source: ocrFile(name) });
  },
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const name = /^\/ocr\/([\w.-]+)/.exec(req.url ?? '')?.[1];
      if (!name || !Object.hasOwn(OCR_FILES, name)) return next();
      res.setHeader('Content-Type', name.endsWith('.js') ? 'text/javascript' : 'application/octet-stream');
      res.end(ocrFile(name));
    });
  },
});

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.1.0') },
  plugins: [
    preact(),
    ocr(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Dinner Bell',
        short_name: 'Dinner Bell',
        description: 'Plan weeknight dinners around the time you have.',
        theme_color: '#c2410c',
        background_color: '#fffaf5',
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        // The ad readers are large and rarely needed, so they're kept only once used.
        globIgnores: ['ocr/**', '**/pdf*', '**/tesseract*', '**/src-*'],
        navigateFallback: 'index.html',
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /\/(?:ocr|assets)\//.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'ad-readers', expiration: { maxEntries: 12 } },
          },
        ],
      },
    }),
  ],
});
