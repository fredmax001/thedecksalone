module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/api', '<rootDir>/src'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  testMatch: ['**/?(*.)+(spec|test).ts?(x)'],
  transform: {
    '^.+\\.tsx?$': ['ts-jest', {
      tsconfig: {
        target: 'ES2020',
        module: 'commonjs',
        moduleDetection: 'force',
        lib: ['ES2020', 'DOM'],
        baseUrl: '.',
        paths: {
          '@/*': ['src/*'],
        },
        strict: false,
        esModuleInterop: true,
        skipLibCheck: true,
        resolveJsonModule: true,
      },
      diagnostics: {
        ignoreCodes: [1343],
      },
    }]
  },
  coverageDirectory: 'coverage',
  collectCoverageFrom: [
    'api/**/*.{ts,js}',
    '!api/**/*.d.ts',
  ],
};
