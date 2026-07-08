// ABOUTME: Vitest config for end-to-end tests driving real Chrome via Puppeteer.
// ABOUTME: Runs in node environment with long timeouts for browser startup and downloads.
export default {
  test: {
    environment: 'node',
    include: ['tests/e2e/**/*.test.js'],
    testTimeout: 60000,
    hookTimeout: 120000,
    env: { TZ: 'UTC' },
  },
};
