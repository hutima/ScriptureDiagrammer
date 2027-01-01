import { defineConfig } from 'vitest/config';
import { fileURLToPath, URL } from 'node:url';

// Node 25+ defines its own `localStorage`, which is undefined unless a storage
// file is given and hides the one happy-dom provides. Older versions of Node
// have nothing to turn off.
const nodeMajor = Number(process.versions.node.split('.')[0]);
const execArgv = nodeMajor >= 25 ? ['--no-experimental-webstorage'] : [];

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    globals: true,
    environment: 'happy-dom',
    include: ['tests/**/*.{test,spec}.{ts,tsx}', 'src/**/*.{test,spec}.{ts,tsx}'],
    setupFiles: ['./tests/setup.ts'],
    poolOptions: { forks: { execArgv } },
  },
});
