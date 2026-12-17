import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 90_000,
  workers: 1,
  use: {
    actionTimeout: 10_000,
    baseURL: 'http://localhost:3100',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev -- --hostname localhost --port 3100',
    url: 'http://localhost:3100',
    reuseExistingServer: !process.env.CI,
    // A fund's page is made on the server, which the tests cannot mock. With no node to ask, on either chain, it holds
    // no figures, and the browser reads the ones each test provides.
    env: {
      ONYX_RPC_URL: 'http://127.0.0.1:9',
      ONYX_INDEXER_URL: 'http://127.0.0.1:9',
      MAINNET_RPC_URL: 'http://127.0.0.1:9',
      MAINNET_INDEXER_URL: 'http://127.0.0.1:9',
    },
    timeout: 120_000,
  },
})
