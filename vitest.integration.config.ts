/**
 * Vitest Configuration for Integration Tests
 *
 * This configuration isolates integration tests from unit tests.
 * Integration tests require network access and a real Stellar RPC endpoint.
 */

import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Integration test files
    include: ["tests/integration/**/*.test.ts"],
    // Exclude unit test files
    exclude: ["src/**/*.test.ts", "node_modules", "dist"],
    // Environment
    environment: "node",
    // Timeout for integration tests (longer for network calls)
    testTimeout: 60_000,
    hookTimeout: 30_000,
    // No coverage for integration tests
    coverage: {
      enabled: false,
    },
    // Run sequentially to be nice to the RPC endpoint
    pool: "forks",
    poolOptions: {
      forks: {
        singleFork: true,
      },
    },
    // Reporter
    reporter: "verbose",
    // Global setup
    globals: true,
  },
});