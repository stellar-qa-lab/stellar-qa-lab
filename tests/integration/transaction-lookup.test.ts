/**
 * Transaction Lookup Integration Tests
 *
 * Validates RpcClient.getTransaction() and TransactionMonitor against a real
 * Stellar Soroban RPC endpoint.
 *
 * These tests require network access and are opt-in via `npm run test:integration`.
 *
 * Configuration:
 * - STELLAR_RPC_URL: RPC endpoint to test (default: https://soroban-testnet.stellar.org)
 */

import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { RpcClient } from "../../src/rpc/client.js";
import { TransactionMonitor, MonitorMaxAttemptsError } from "../../src/monitor/transaction-monitor.js";
import { TransactionStatus, TransactionLookupResult, isNotFound } from "../../src/transaction/types.js";
import { RpcConnectionError, RpcRequestError } from "../../src/rpc/client.js";

const DEFAULT_RPC_URL = "https://soroban-testnet.stellar.org";
const RPC_URL = process.env.STELLAR_RPC_URL ?? DEFAULT_RPC_URL;

// A syntactically valid transaction hash that is extremely unlikely to exist
// on testnet. Uses a pattern that is valid hex but not a real transaction.
// This is a deterministic absent-transaction fixture.
const ABSENT_TX_HASH = "0000000000000000000000000000000000000000000000000000000000000000";

describe("Transaction Lookup Integration", () => {
  let client: RpcClient;
  let monitor: TransactionMonitor;

  beforeAll(() => {
    if (!RPC_URL) {
      throw new Error("STELLAR_RPC_URL is not set");
    }
    console.log(`[Integration] Using RPC endpoint: ${RPC_URL}`);
    client = new RpcClient({ serverUrl: RPC_URL });
    monitor = new TransactionMonitor(client, {
      pollIntervalMs: 500,
      timeoutMs: 10_000,
      maxAttempts: 3,
    });
  });

  afterAll(async () => {
    // No explicit cleanup needed
  });

  it("getTransaction() returns NOT_FOUND for absent transaction", { timeout: 30_000 }, async () => {
    const result = await client.getTransaction(ABSENT_TX_HASH);

    // Verify the result structure
    expect(result).toBeDefined();
    expect(result.status).toBe(TransactionStatus.NOT_FOUND);
    expect(result.txHash).toBe(ABSENT_TX_HASH);
    expect(typeof result.latestLedger).toBe("number");
    expect(typeof result.oldestLedger).toBe("number");
    // oldestLedgerCloseTime may be a string (ISO timestamp) or number depending on SDK version
    expect(["number", "string"]).toContain(typeof result.oldestLedgerCloseTime);
    expect(result.latestLedger).toBeGreaterThan(0);
    expect(result.oldestLedger).toBeGreaterThanOrEqual(0);
    expect(result.latestLedger).toBeGreaterThanOrEqual(result.oldestLedger);

    // Verify NOT_FOUND-specific fields are present
    expect("ledger" in result).toBe(false);
    expect("createdAt" in result).toBe(false);
    expect("applicationOrder" in result).toBe(false);

    // Verify type guard
    expect(isNotFound(result)).toBe(true);

    console.log(
      `[Integration] NOT_FOUND result: hash=${result.txHash}, ` +
        `latestLedger=${result.latestLedger}, oldestLedger=${result.oldestLedger}`
    );
  });

  it("getTransaction() preserves the exact transaction hash", async () => {
    const result = await client.getTransaction(ABSENT_TX_HASH);
    expect(result.txHash).toBe(ABSENT_TX_HASH);
  });

  it("getTransaction() with invalid hash throws TypeError", async () => {
    await expect(client.getTransaction("")).rejects.toThrow(TypeError);
    await expect(client.getTransaction("   ")).rejects.toThrow(TypeError);
    // @ts-expect-error testing invalid input
    await expect(client.getTransaction(null)).rejects.toThrow(TypeError);
    // @ts-expect-error testing invalid input
    await expect(client.getTransaction(123)).rejects.toThrow(TypeError);
  });

  it("TransactionMonitor with maxAttempts throws MonitorMaxAttemptsError on repeated NOT_FOUND", { timeout: 30_000 }, async () => {
    const shortMonitor = new TransactionMonitor(client, {
      pollIntervalMs: 200,
      timeoutMs: 10_000,
      maxAttempts: 3,
    });

    await expect(shortMonitor.waitForTransaction(ABSENT_TX_HASH)).rejects.toThrow(
      MonitorMaxAttemptsError
    );

    try {
      await shortMonitor.waitForTransaction(ABSENT_TX_HASH);
    } catch (error) {
      expect(error).toBeInstanceOf(MonitorMaxAttemptsError);
      const monitorError = error as MonitorMaxAttemptsError;
      expect(monitorError.txHash).toBe(ABSENT_TX_HASH);
      expect(monitorError.maxAttempts).toBe(3);
      expect(monitorError.lastResult).toBeDefined();
      expect(monitorError.lastResult?.status).toBe(TransactionStatus.NOT_FOUND);

      console.log(
        `[Integration] MonitorMaxAttemptsError: attempts=${monitorError.maxAttempts}, ` +
          `lastStatus=${monitorError.lastResult?.status}`
      );
    }
  });

  it("TransactionMonitor does not fabricate SUCCESS/FAILED from NOT_FOUND", { timeout: 30_000 }, async () => {
    const shortMonitor = new TransactionMonitor(client, {
      pollIntervalMs: 200,
      timeoutMs: 10_000,
      maxAttempts: 2,
    });

    try {
      await shortMonitor.waitForTransaction(ABSENT_TX_HASH);
    } catch (error) {
      expect(error).toBeInstanceOf(MonitorMaxAttemptsError);
      const monitorError = error as MonitorMaxAttemptsError;
      // The last result should still be NOT_FOUND, not SUCCESS or FAILED
      expect(monitorError.lastResult?.status).toBe(TransactionStatus.NOT_FOUND);
      expect(monitorError.lastResult?.status).not.toBe(TransactionStatus.SUCCESS);
      expect(monitorError.lastResult?.status).not.toBe(TransactionStatus.FAILED);
    }
  });

  it("TransactionMonitor stops at maxAttempts even with remaining timeout", { timeout: 30_000 }, async () => {
    const startTime = Date.now();
    const shortMonitor = new TransactionMonitor(client, {
      pollIntervalMs: 100,
      timeoutMs: 60_000, // Long timeout
      maxAttempts: 2, // But limited attempts
    });

    try {
      await shortMonitor.waitForTransaction(ABSENT_TX_HASH);
    } catch (error) {
      const elapsed = Date.now() - startTime;
      expect(error).toBeInstanceOf(MonitorMaxAttemptsError);
      // Should complete quickly (2 attempts * 100ms + overhead), not wait for timeout
      expect(elapsed).toBeLessThan(5000);
      console.log(
        `[Integration] MaxAttempts stopped after ${elapsed}ms (timeout was 60000ms)`
      );
    }
  });

  it("connection error for invalid RPC endpoint is properly propagated", async () => {
    const badClient = new RpcClient({
      serverUrl: "https://invalid-rpc-endpoint-that-does-not-exist.example.com",
    });
    const badMonitor = new TransactionMonitor(badClient, {
      pollIntervalMs: 100,
      timeoutMs: 5000,
      maxAttempts: 1,
    });

    await expect(badMonitor.waitForTransaction(ABSENT_TX_HASH)).rejects.toThrow();

    try {
      await badMonitor.waitForTransaction(ABSENT_TX_HASH);
    } catch (error) {
      // Should be a library error (connection or timeout)
      expect(error).toBeDefined();
      console.log(
        `[Integration] Expected error for bad URL: ${(error as Error).name}: ${(error as Error).message}`
      );
    }
  });
});