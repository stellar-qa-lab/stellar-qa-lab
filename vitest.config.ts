/**
 * Vitest Configuration for Unit Tests
 *
 * This configuration explicitly excludes integration and package-distribution
 * tests. Integration tests use vitest.integration.config.ts and package
 * verification uses vitest.package.config.ts.
 */

import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Unit test files
    include: ["src/**/*.test.ts"],
    // Exclude integration and package-distribution tests
    exclude: [
      "src/package-verification.test.ts",
      "tests/integration/**/*.test.ts",
      "node_modules",
      "dist",
    ],
    // Environment
    environment: "node",
    // Timeout for unit tests
    testTimeout: 10_000,
    hookTimeout: 5_000,
    // Coverage for unit tests
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      exclude: ["**/*.test.ts", "**/*.config.ts", "dist/**"],
    },
    // Run in parallel
    pool: "forks",
    singleFork: false,
    // Reporter
    reporter: "default",
    // Global setup
    globals: true,
  },
});