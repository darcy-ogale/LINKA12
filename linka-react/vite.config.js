import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { skeletonBootJs, skeletonCss, skeletonStatic } from './src/lib/skeleton.js';

// Puts the grey app skeleton (shown when a page is refreshed) into index.html, so it is on screen before any script runs,
// with the small script that picks the skeleton layout for the address (Home, Profile, Messages or another page).
const bootSkeleton = () => ({
  name: 'linka-boot-skeleton',
  transformIndexHtml: (html) => html.replace('/*lk-skeleton-css*/', () => skeletonCss).replace('/*lk-skeleton-js*/', () => skeletonBootJs).replace('<!--lk-skeleton-->', () => skeletonStatic),
});

export default defineConfig({
  plugins: [react(), bootSkeleton()],
  server: { port: 5173 },
});
