import { defineConfig } from 'vite';

// Relative base so the build works on GitHub Pages under /<repo>/
export default defineConfig({
  base: './',
  build: {
    target: 'es2022', chunkSizeWarningLimit: 4000,
    // four pages: the city sim (index.html), the VR flight desk (vr.html), the Drone Academy (academy.html) and the airplane (plane.html)
    rollupOptions: { input: { main: 'index.html', academy: 'academy.html', plane: 'plane.html', desk: 'vr.html' } }
  }
});
