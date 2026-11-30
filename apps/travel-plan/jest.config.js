const path = require('path');

const rnRoot = path.resolve(__dirname, 'node_modules/react-native');
const reactRoot = path.resolve(__dirname, 'node_modules/react');
const rtrRoot = path.resolve(__dirname, 'node_modules/react-test-renderer');

/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo',
  collectCoverageFrom: [
    'utils/**/*.{ts,tsx}',
    '!**/*.d.ts',
    '!**/__tests__/**',
    '!utils/departureNotifications.ts',
  ],
  coverageThreshold: {
    global: {
      branches: 70,
      functions: 80,
      lines: 80,
      statements: 80,
    },
  },
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  testMatch: ['**/__tests__/**/*.(test|spec).(ts|tsx|js|mjs)'],
  modulePathIgnorePatterns: ['<rootDir>/android/', '<rootDir>/ios/'],
  // Override jest-expo / @react-native/jest-preset mappers that resolve the
  // monorepo-root Expo 54 / RN 0.81 / React 19.1 tree.
  moduleNameMapper: {
    '^react-native/setup-env$': path.join(rnRoot, 'src/setup-env.js'),
    '^react-native/react-private-interface$': path.join(
      rnRoot,
      'src/react-private-interface.js',
    ),
    '^react-native/asset-registry$': path.join(rnRoot, 'src/asset-registry.js'),
    '^react-native/unstable-internals-do-not-use$': path.join(
      rnRoot,
      'src/unstable-internals-do-not-use.js',
    ),
    '^react-native$': rnRoot,
    '^react-native/(.*)$': `${rnRoot}/$1`,
    '^react$': reactRoot,
    '^react/(.*)$': `${reactRoot}/$1`,
    '^react-test-renderer$': rtrRoot,
    '^react-test-renderer/(.*)$': `${rtrRoot}/$1`,
  },
};
