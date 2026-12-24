import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: { testTimeout: 30000, include: ['packages/**/*.test.ts', 'apps/**/*.test.ts'] },
});
