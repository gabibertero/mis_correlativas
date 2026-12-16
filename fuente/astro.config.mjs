import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://gabibertero.github.io',
  outDir: './dist/sitio', // El build no vacía la carpeta publicada ni la demo.
  base: '/mis_correlativas/',
  output: 'static',
  build: { assets: 'assets-astro' }, // sin guion bajo: Jekyll ignora carpetas con _
});
