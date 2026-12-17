import { defineConfig } from 'vite';

export default defineConfig({
  // Relative URLs let the site run at a domain root or under a project path.
  base: './',
  esbuild: { jsx: 'automatic' },
  build: { assetsInlineLimit: 0, modulePreload: false },
  plugins: [{
    name: 'projects-page',
    enforce: 'post',
    generateBundle(_, bundle) {
      // Static hosts can serve a direct visit to /work/ without a rewrite rule.
      const home = bundle['index.html'].source;
      const work = home
        .replace(/<title>(.*?)<\/title>/, '<title>$1 — Projects</title>')
        .replace(/(href|src)="\.\//g, '$1="../');
      this.emitFile({ type: 'asset', fileName: 'work/index.html', source: work });
    }
  }]
});
