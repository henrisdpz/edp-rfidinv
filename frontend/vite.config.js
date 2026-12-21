import { defineConfig } from 'vite';

const api = 'http://127.0.0.1:8080';
const proxy = {
  '/api': api,
  '/docs': api,
  '/openapi.json': api,
  '/auth-ui': api,
  '/field': api,
  '/common.js': api,
  '/style.css': api,
  '/logo.png': api,
};

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  server: { proxy, port: 5174 },
  preview: { proxy },
});
