export default {
  projects: [
    {
      displayName: 'unit',
      testEnvironment: 'node',
      testMatch: ['**/?(*.)+(test).js'],
      testPathIgnorePatterns: ['\\.integration\\.test\\.js$'],
      transform: {},
    },
    {
      displayName: 'integration',
      testEnvironment: 'node',
      testMatch: ['**/*.integration.test.js'],
      setupFilesAfterEnv: ['<rootDir>/__tests__/integration.setup.js'],
      transform: {},
    },
  ],
  collectCoverageFrom: [
    'routes/**/*.js',
    'services/**/*.js',
    'src/services/**/*.js',
    'validators/**/*.js',
    'middleware/**/*.js',
    'repositories/**/*.js',
    '!**/*.integration.test.js',
  ],
  coverageThreshold: {
    global: {
      branches: 70,
      functions: 70,
      lines: 70,
      statements: 70,
    },
  },
};
