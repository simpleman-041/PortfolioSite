import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/PortfolioSite/' : '/',
  plugins: [{
    name: 'portfolio-static-assets',
    apply: 'build',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        // Keep the blocking intro script and the deferred journey script in their original positions.
        return html.replace(/<script src="src\/(?:motion|journey)\.js"/g, '$& vite-ignore');
      },
    },
    generateBundle() {
      const content = readFileSync(new URL('src/content.json', import.meta.url), 'utf8');
      const { profile, projects } = JSON.parse(content);
      const imagePaths = [
        ...profile.links.map(link => link.icon).filter(Boolean),
        ...profile.photos.map(photo => photo.src),
        ...projects.map(project => project.image),
      ];
      // Images assigned at runtime must keep the relative URLs stored in the JSON.
      for (const path of imagePaths) {
        if (!/^img\/[\w./-]+$/.test(path) || path.split('/').includes('..')) {
          throw new Error(`Invalid portfolio image path: ${path}`);
        }
      }
      const staticFiles = new Set([
        'src/content.json',
        'src/motion.js',
        'src/journey.js',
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
  }, {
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
