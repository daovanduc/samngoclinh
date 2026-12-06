import { defineConfig } from 'astro/config';

export default defineConfig({
  output: 'static',
  // Public address used for canonical and Open Graph links; override with SITE_URL.
  site: process.env.SITE_URL || 'https://thaonguyensamngoclinh.vn',
});
