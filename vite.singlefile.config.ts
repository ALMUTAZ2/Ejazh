import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'inline-single-file-html',
      apply: 'build',
      enforce: 'post',
      generateBundle(_options, bundle) {
        const htmlAsset = Object.values(bundle).find(
          (item) => item.type === 'asset' && item.fileName === 'index.html'
        );
        if (!htmlAsset || htmlAsset.type !== 'asset') return;

        let html = typeof htmlAsset.source === 'string' ? htmlAsset.source : Buffer.from(htmlAsset.source).toString('utf8');

        const cssAssets = Object.values(bundle).filter(
          (item) => item.type === 'asset' && item.fileName.endsWith('.css')
        );
        const jsChunks = Object.values(bundle).filter(
          (item) => item.type === 'chunk' && item.isEntry
        );

        let stylesHtml = '';
        for (const css of cssAssets) {
          if (css.type !== 'asset') continue;
          const cssText = typeof css.source === 'string' ? css.source : Buffer.from(css.source).toString('utf8');
          stylesHtml += `<style>${cssText}</style>\n`;
          const escapedName = css.fileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          html = html.replace(new RegExp(`<link[^>]*href=["']/?${escapedName}["'][^>]*>`, 'gi'), '');
          delete bundle[css.fileName];
        }

        let scriptsHtml = '';
        for (const js of jsChunks) {
          if (js.type !== 'chunk') continue;
          const safeCode = js.code.replace(/<\/script>/gi, '<\\/script>');
          scriptsHtml += `<script>${safeCode}</script>\n`;
          const escapedName = js.fileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          html = html.replace(new RegExp(`<script[^>]*src=["']/?${escapedName}["'][^>]*><\\/script>`, 'gi'), '');
          delete bundle[js.fileName];
        }

        html = html.replace('</head>', () => `${stylesHtml}</head>`);
        html = html.replace('</body>', () => `${scriptsHtml}</body>`);

        htmlAsset.source = html;
      },
      closeBundle() {
        const builtHtml = path.resolve(__dirname, 'dist-single', 'index.html');
        const targetHtml = path.resolve(__dirname, 'Ejazati-Local.html');
        if (fs.existsSync(builtHtml)) {
          fs.copyFileSync(builtHtml, targetHtml);
        }
      },
    },
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  build: {
    outDir: 'dist-single',
    emptyOutDir: true,
    assetsInlineLimit: 100000000,
    cssCodeSplit: false,
    rolldownOptions: {
      output: {
        inlineDynamicImports: true,
        format: 'iife',
        entryFileNames: 'bundle.js',
      },
    },
  },
});
