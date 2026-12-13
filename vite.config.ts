import { defineConfig } from 'vite';

// Relative base so the build works on GitHub Pages under /<repo>/
export default defineConfig({
  base: './',
  build: {
    target: 'es2022', chunkSizeWarningLimit: 4000,
    // two pages: the Skyline city sim (index.html) and the Drone Academy (academy.html)
    rollupOptions: { input: { main: 'index.html', academy: 'academy.html' } }
  }
});
