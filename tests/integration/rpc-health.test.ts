/**
 * RPC Health Integration Tests
 *
 * Validates HealthChecker and RpcClient against a real Stellar Soroban RPC endpoint.
 * These tests require network access and are opt-in via `npm run test:integration`.
 *
 * Configuration:
 * - STELLAR_RPC_URL: RPC endpoint to test (default: https://soroban-testnet.stellar.org)
 */

import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { RpcClient } from "../../src/rpc/client.js";
import { HealthChecker, HealthCheckTimeoutError } from "../../src/diagnostics/health-checker.js";
import { RpcConnectionError, RpcRequestError, RpcError } from "../../src/rpc/client.js";

const DEFAULT_RPC_URL = "https://soroban-testnet.stellar.org";
const RPC_URL = process.env.STELLAR_RPC_URL ?? DEFAULT_RPC_URL;

describe("RPC Health Integration", () => {
  let client: RpcClient;
  let checker: HealthChecker;

  beforeAll(() => {
    if (!RPC_URL) {
      throw new Error("STELLAR_RPC_URL is not set");
    }
    console.log(`[Integration] Using RPC endpoint: ${RPC_URL}`);
    client = new RpcClient({ serverUrl: RPC_URL });
    checker = new HealthChecker(client, {
      pollIntervalMs: 1000,
      timeoutMs: 30_000,
    });
  });

  afterAll(async () => {
    // No explicit cleanup needed for RpcClient
  });

  it("getHealth() returns valid health structure from live RPC", async () => {
    const health = await client.getHealth();

    // Verify structure
    expect(health).toBeDefined();
    expect(typeof health.latestLedger).toBe("number");
    expect(typeof health.ledgerRetentionWindow).toBe("number");
    expect(typeof health.oldestLedger).toBe("number");
    expect(typeof health.isHealthy).toBe("boolean");
    expect(health.status).toBe("healthy");

    // Verify ledger values are reasonable
    expect(health.latestLedger).toBeGreaterThan(0);
    expect(health.ledgerRetentionWindow).toBeGreaterThan(0);
    expect(health.oldestLedger).toBeGreaterThanOrEqual(0);
    expect(health.latestLedger).toBeGreaterThanOrEqual(health.oldestLedger);

    console.log(
      `[Integration] Health: latest=${health.latestLedger}, ` +
        `oldest=${health.oldestLedger}, window=${health.ledgerRetentionWindow}, ` +
        `healthy=${health.isHealthy}`
    );
  });

  it("HealthChecker.checkHealth() wraps health info correctly", async () => {
    const result = await checker.checkHealth();

    expect(result).toBeDefined();
    expect(result.health).toBeDefined();
    expect(typeof result.isHealthy).toBe("boolean");
    expect(typeof result.checkedAt).toBe("number");
    expect(result.isHealthy).toBe(result.health.isHealthy);
    expect(result.checkedAt).toBeGreaterThan(Date.now() - 60_000); // Recent

    console.log(
      `[Integration] checkHealth: healthy=${result.isHealthy}, ` +
        `checkedAt=${new Date(result.checkedAt).toISOString()}`
    );
  });

  it("HealthChecker.getLedgerRange() extracts correct ledger range", async () => {
    const health = await client.getHealth();
    const range = await checker.getLedgerRange();

    expect(range).toBeDefined();
    expect(range.latest).toBe(health.latestLedger);
    expect(range.oldest).toBe(health.oldestLedger);
    expect(range.latest).toBeGreaterThanOrEqual(range.oldest);

    console.log(
      `[Integration] Ledger range: latest=${range.latest}, oldest=${range.oldest}`
    );
  });

  it("HealthChecker.waitForHealthy() returns when RPC reports healthy", async () => {
    // Since the default testnet endpoint should be healthy, this should return quickly
    const health = await checker.waitForHealthy(10_000);

    expect(health).toBeDefined();
    expect(health.isHealthy).toBe(true);
    expect(health.latestLedger).toBeGreaterThan(0);

    console.log(
      `[Integration] waitForHealthy: healthy=${health.isHealthy}, ` +
        `latestLedger=${health.latestLedger}`
    );
  });

  it("errors propagate correctly for invalid RPC URL", async () => {
    const badClient = new RpcClient({
      serverUrl: "https://invalid-rpc-endpoint-that-does-not-exist.example.com",
    });
    const badChecker = new HealthChecker(badClient, {
      pollIntervalMs: 100,
      timeoutMs: 5000,
    });

    await expect(badChecker.waitForHealthy(5000)).rejects.toThrow();

    // Verify the error type - could be connection or timeout depending on DNS
    try {
      await badChecker.waitForHealthy(5000);
    } catch (error) {
      // Should be a library error, not a raw Error
      expect(error).toBeDefined();
      console.log(
        `[Integration] Expected error for bad URL: ${(error as Error).name}: ${(error as Error).message}`
      );
    }
  });

  it("RPC connection error is properly wrapped for invalid DNS", { timeout: 15_000 }, async () => {
    // Use an invalid DNS name that will fail fast with ENOTFOUND
    const badClient = new RpcClient({
      serverUrl: "https://invalid-rpc-endpoint-that-does-not-exist.example.com",
    });
    const badChecker = new HealthChecker(badClient, {
      pollIntervalMs: 100,
      timeoutMs: 10_000,
    });

    await expect(badChecker.checkHealth()).rejects.toThrow();
    try {
      await badChecker.checkHealth();
    } catch (error) {
      // Should be a library error - could be RpcConnectionError, RpcRequestError, or RpcError
      // depending on the exact failure mode
      expect(
        error instanceof RpcConnectionError ||
          error instanceof RpcRequestError ||
          error instanceof RpcError
      ).toBe(true);
      console.log(
        `[Integration] Library error properly wrapped: ${(error as Error).name}: ${(error as Error).message}`
      );
    }
  });
});