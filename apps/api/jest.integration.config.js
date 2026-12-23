// Integration tests talk to a real MinIO/S3 server (see infra/docker-compose.yml).
// They are kept out of `npm test` and run with `npm run test:integration`.
module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: 'src',
  testRegex: '.*\\.int-spec\\.ts$',
  transform: {
    '^.+\\.(t|j)s$': 'ts-jest',
  },
  testEnvironment: 'node',
  testTimeout: 30000,
};
