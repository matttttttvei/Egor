import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

function scanModelFiles(rootDir: string, relPrefix = ''): string[] {
  if (!fs.existsSync(rootDir)) return [];
  const results: string[] = [];
  const entries = fs.readdirSync(rootDir, {withFileTypes: true});
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === '__MACOSX') continue;
    const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    const fullPath = path.join(rootDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...scanModelFiles(fullPath, relPath));
    } else if (/\.(fbx|glb|gltf|zip)$/i.test(entry.name)) {
      results.push(relPath);
    }
  }
  return results;
}

const MODEL_FOLDERS = ['rival', 'jerboa'] as const;

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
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
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          for (const folder of MODEL_FOLDERS) {
            const modelPublic = path.resolve(__dirname, 'public/models', folder);
            const modelDist = path.resolve(distDir, 'models', folder);
            if (fs.existsSync(modelPublic) && fs.existsSync(distDir)) {
              fs.mkdirSync(modelDist, {recursive: true});
              const files = scanModelFiles(modelPublic);
              fs.writeFileSync(
                path.join(modelDist, 'index.json'),
                JSON.stringify({files}, null, 2)
              );
            }
          }
          if (fs.existsSync(distDir)) {
            fs.writeFileSync(path.join(distDir, '.nojekyll'), '');
          }
        },
      },
      {
        name: 'models-auto-index',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            const url = (req.url || '').split('?')[0];
            for (const folder of MODEL_FOLDERS) {
              if (url === `/models/${folder}/index.json`) {
                const dir = path.resolve(__dirname, 'public/models', folder);
                const files = scanModelFiles(dir);
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({files}));
                return;
              }
            }
            next();
          });
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react', 'three'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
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
