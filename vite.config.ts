import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const move = readFileSync(new URL('./src/move.js', import.meta.url), 'utf8'), gate = readFileSync(new URL('./src/gate.js', import.meta.url), 'utf8');

// Relative base so the same build works on upsyfly.pages.dev and on the old address, GitHub Pages under /<repo>/
export default defineConfig({
  base: './',
  plugins: [{ name: 'move', transformIndexHtml: (_, c) => /^\/(index|plane|vr|stories|privacy)\.html$/.test(c.path) ? [{ tag: 'script', children: move, injectTo: 'head-prepend' }] : [] }, { name: 'gate', transformIndexHtml: (_, c) => /^\/(index|plane|vr|guns)\.html$/.test(c.path) ? [{ tag: 'script', children: gate, injectTo: 'body-prepend' }] : [] }],
  build: {
    target: 'es2022', chunkSizeWarningLimit: 4000,
    // the pages: the city sim (index.html), the VR flight desk (vr.html), the Drone Academy (academy.html), its school version on trial with its teacher's page (pilot/), the airplane (plane.html) the flight stories (stories.html) the privacy page (privacy.html) and Gunns and Roses, the shooting game in beta (guns.html)
    rollupOptions: { input: { main: 'index.html', academy: 'academy.html', pilot: 'pilot/index.html', teacher: 'pilot/teacher.html', look: 'academy-look.html', plane: 'plane.html', desk: 'vr.html', stories: 'stories.html', privacy: 'privacy.html', guns: 'guns.html' } }
  }
});
