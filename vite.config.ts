import { defineConfig } from 'vite';

// Relative base so the build works on GitHub Pages under /<repo>/
export default defineConfig({
  base: './',
  build: {
    target: 'es2022', chunkSizeWarningLimit: 4000,
    // the pages: the city sim (index.html), the VR flight desk (vr.html), the Drone Academy (academy.html), its teacher's page (teacher.html), the airplane (plane.html) and the flight stories (stories.html)
    rollupOptions: { input: { main: 'index.html', academy: 'academy.html', teacher: 'teacher.html', look: 'academy-look.html', plane: 'plane.html', desk: 'vr.html', stories: 'stories.html' } }
  }
});
