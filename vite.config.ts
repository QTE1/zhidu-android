import {readFileSync} from 'node:fs'
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: './',
  define: {
    'import.meta.env.VITE_ZHIDU_ANDROID_VERSION': JSON.stringify(
      readFileSync('android/app/build.gradle','utf8').match(/versionName\s+"([^"]+)"/)?.[1]
    )
  },
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    open: false,
  },
});
