// @ts-check
import { defineConfig } from 'astro/config';

// Сейчас сайт живёт на GitHub Pages: https://demenkon.github.io/nd-creative/
// Когда подключим свой домен — поменять site на домен и убрать base.
export default defineConfig({
  site: 'https://demenkon.github.io',
  base: '/nd-creative',
});
