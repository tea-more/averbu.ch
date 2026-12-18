import { defineConfig } from 'vite';

export default defineConfig({
  // Relative URLs let the site run at a domain root or under a project path.
  base: './',
  esbuild: { jsx: 'automatic' },
  build: { assetsInlineLimit: 0, modulePreload: false },
  plugins: [{
    name: 'portfolio-pages',
    enforce: 'post',
    generateBundle(_, bundle) {
      // Each client-side route needs a real page for direct visits on GitHub Pages.
      const home = bundle['index.html'].source;
      for (const [folder, title] of [['work', 'Projects'], ['ask', 'Ask'], ['chat', 'Ask']]) {
        const source = home
          .replace(/<title>(.*?)<\/title>/, `<title>$1 — ${title}</title>`)
          .replace(/(href|src)="\.\//g, '$1="../');
        this.emitFile({ type: 'asset', fileName: folder + '/index.html', source });
      }
    }
  }]
});
