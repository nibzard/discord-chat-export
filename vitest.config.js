// ABOUTME: Vitest config for unit and integration tests running under jsdom.
// ABOUTME: Pins TZ=UTC so local-time timestamp rendering is deterministic in tests.
export default {
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.js', 'tests/integration/**/*.test.js'],
    env: { TZ: 'UTC' },
  },
};
