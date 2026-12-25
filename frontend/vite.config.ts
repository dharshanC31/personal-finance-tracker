import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Preview only: keep content clear of phone status/navigation bars (insets are 0 on desktop).
const previewHead = {
  name: 'preview-head',
  transformIndexHtml: () => [{
    tag: 'style', injectTo: 'head' as const,
    children: ':root{box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}html{background:#f8fafc;color-scheme:light;scroll-padding-top:env(safe-area-inset-top,0px)}',
  }],
};

// Desktop only: strict Content-Security-Policy (no remote content, no network at all).
const desktopCsp = {
  name: 'desktop-csp',
  transformIndexHtml: () => [{
    tag: 'meta', injectTo: 'head-prepend' as const,
    attrs: { 'http-equiv': 'Content-Security-Policy',
      content: "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'" },
  }],
};

// Normal builds: unchanged. `--mode preview` builds ONE self-contained HTML file (JS + CSS inlined).
export default defineConfig(({ mode }) => ({
  // Electron loads the page from a file path, so asset URLs must be relative. Other builds keep '/'.
  base: mode === 'desktop' ? './' : '/',
  plugins: [
    react(),
    ...(mode === 'preview' ? [viteSingleFile(), previewHead] : []),
    ...(mode === 'desktop' ? [desktopCsp] : []),
  ],
}));
