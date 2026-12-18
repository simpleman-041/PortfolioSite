import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

function portfolioAssets() {
  let content, imagePaths;
  return {
    name: 'portfolio-static-assets',
    apply: 'build',
    buildStart() {
      this.addWatchFile('src/content.json');
      content = readFileSync(new URL('src/content.json', import.meta.url), 'utf8');
      const { profile, projects } = JSON.parse(content);
      imagePaths = new Set([
        ...profile.links.map(link => link.icon).filter(Boolean),
        ...profile.photos.map(photo => photo.src),
        ...projects.map(project => project.image),
      ]);
      // Images assigned at runtime must keep the relative URLs stored in the JSON.
      for (const path of imagePaths) {
        if (!/^img\/[\w./-]+$/.test(path) || path.split('/').includes('..')) {
          throw new Error(`Invalid portfolio image path: ${path}`);
        }
      }
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        // Keep the blocking intro in place. Snapshot images share the JSON URLs
        // so Vite doesn't emit another copy or inline an icon under a second URL.
        return html.replace('<script src="src/motion.js"', '$& vite-ignore')
          // Bundle the ordered animation scripts for deployment. Local files use classic defer.
          .replace(/<script defer src="(src\/[\w-]+\.js)"/g, '<script type="module" src="$1"')
          .replace(/<img src="([^"]+)"/g, (tag, path) => imagePaths.has(path) ? tag + ' vite-ignore' : tag);
      },
    },
    generateBundle() {
      const staticFiles = new Set([
        'src/content.json',
        'src/motion.js',
        'img/web/sea_trip.webp', // Keep the URL used by social previews stable across deployments.
        'img/web/wave.webp', // Read from the HTML data-src attribute near the end of the journey.
        'fonts/OFL.txt',
        ...imagePaths,
      ]);
      for (const fileName of staticFiles) {
        this.emitFile({
          type: 'asset',
          fileName,
          source: fileName === 'src/content.json'
            ? content
            : readFileSync(new URL(fileName, import.meta.url)),
        });
      }
    },
  };
}

export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/PortfolioSite/' : '/',
  plugins: [portfolioAssets(), {
    name: 'portfolio-styles-before-intro',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        // Vite appends the compiled stylesheet to the head. The intro reads its font rules.
        const stylesheet = html.match(/<link rel="stylesheet" crossorigin href="[^"]+\.css">/);
        if (!stylesheet) return html;
        return html.replace(stylesheet[0], '').replace(
          '<script src="src/motion.js"',
          `${stylesheet[0]}\n    <script src="src/motion.js"`,
        );
      },
    },
  }],
}));
