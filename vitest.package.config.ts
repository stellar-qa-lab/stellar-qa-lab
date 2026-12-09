/**
 * Vitest Configuration for Package Distribution Verification
 *
 * This configuration isolates package build/pack/install verification from
 * ordinary unit tests. It requires the package to be buildable and the npm
 * registry (or cache) to be available for consumer installs.
 */

import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Package-distribution test file
    include: ["src/package-verification.test.ts"],
    // Environment
    environment: "node",
    // Package installs and builds are slower than unit tests
    testTimeout: 120_000,
    hookTimeout: 120_000,
    // Keep the single verification file isolated
    pool: "forks",
    maxWorkers: 1,
    // Reporter
    reporter: "default",
  },
});
