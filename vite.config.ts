import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      {
        name: 'copy-static-portal-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const folders = [
            {from: path.resolve(__dirname, 'css'), to: path.resolve(distDir, 'css')},
            {from: path.resolve(__dirname, 'js'), to: path.resolve(distDir, 'js')},
            {from: path.resolve(__dirname, 'src/assets'), to: path.resolve(distDir, 'src/assets')},
          ];
          for (const folder of folders) {
            if (fs.existsSync(distDir) && fs.existsSync(folder.from)) {
              fs.cpSync(folder.from, folder.to, {recursive: true, force: true});
            }
          }
          const extraFiles = ['supabase-schema.sql', 'README.md'];
          for (const file of extraFiles) {
            const src = path.resolve(__dirname, file);
            const dest = path.resolve(distDir, file);
            if (fs.existsSync(distDir) && fs.existsSync(src)) {
              fs.copyFileSync(src, dest);
            }
          }
        },
      },
    ],
    build: {
      rollupOptions: {
        input: {
          main: path.resolve(__dirname, 'index.html'),
          admin: path.resolve(__dirname, 'admin.html'),
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
