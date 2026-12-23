import { resolve } from 'node:path';
import { defineConfig } from '@playwright/test';
import browser from './playwright.config';

const baseURL = 'http://127.0.0.1:4178';

// Exercise the built frontend and Fastify together. Never attach to a running
// game, use its saves, or use credentials from the developer's environment.
export default defineConfig({
  ...browser,
  timeout: 90_000,
  use: { ...browser.use, baseURL },
  webServer: {
    command: 'npm start',
    url: baseURL,
    reuseExistingServer: false,
    env: {
      HOST: '127.0.0.1',
      PORT: '4178',
      AGENT_API_KEY: '',
      TWELVE_DATA_API_KEY: '',
      FX_SAVE_DIR: resolve('test-results/production-saves'),
    },
  },
});
