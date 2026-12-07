import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Move the big module script to the end of <body> so the loading text paints first (Xbox Edge shows a blank page otherwise).
const scriptLast = (): Plugin => ({
  name: 'script-last',
  enforce: 'post',
  generateBundle(_, bundle) {
    for (const file of Object.values(bundle)) {
      if (file.type !== 'asset' || !file.fileName.endsWith('.html')) continue;
      const html = String(file.source);
      const from = html.indexOf('<script type="module"'), to = html.indexOf('</script>', from) + '</script>'.length;
      const body = html.lastIndexOf('</body>');
      if (from < 0 || to < from || body < to) continue;
      file.source = html.slice(0, from) + html.slice(to, body) + html.slice(from, to) + '\n' + html.slice(body);
    }
  },
});

export default defineConfig({
  base: './',
  plugins: [viteSingleFile(), scriptLast()],
  build: { target: 'es2020', assetsInlineLimit: 100000000, chunkSizeWarningLimit: 4000 },
});
