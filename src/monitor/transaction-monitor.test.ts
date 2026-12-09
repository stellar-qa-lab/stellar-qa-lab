/**
 * Tests for TransactionMonitor
 *
 * Verifies polling behavior, timeout handling, error propagation,
 * and configuration validation.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { TransactionMonitor, createTransactionMonitor, MonitorTimeoutError, MonitorMaxAttemptsError, type MonitorConfig } from "./transaction-monitor.js";
import { RpcClient, RpcConnectionError, RpcRequestError, RpcError, type RpcClientConfig } from "../rpc/client.js";
import { TransactionLookupResult, TransactionStatus, isTerminal, isNotFound } from "../transaction/types.js";
import { NetworkError, BadResponseError, BadRequestError } from "@stellar/stellar-sdk";

// Mock the SDK's rpc module to avoid actual network calls
vi.mock("@stellar/stellar-sdk/rpc", async (importOriginal) => {
  const actual = await importOriginal();

  class MockServer {
    getTransaction = vi.fn();
    getHealth = vi.fn().mockResolvedValue({
      status: "healthy" as const,
      latestLedger: 1000,
      ledgerRetentionWindow: 10000,
      oldestLedger: 500,
    });
  }

  return {
    ...actual,
    Server: MockServer,
  };
});

// Mock timers for controlled time advancement
vi.useFakeTimers();

describe("TransactionMonitor", () => {
  const validRpcConfig: RpcClientConfig = {
    serverUrl: "https://soroban-testnet.stellar.org",
  };

  const validHash = "a1b2c3d4e5f6789012345678901234567890abcdef1234567890abcdef123456";

  const successResult: TransactionLookupResult = {
    status: TransactionStatus.SUCCESS,
    txHash: validHash,
    ledger: 950,
    createdAt: 1234567800,
    applicationOrder: 1,
    returnValue: undefined,
    events: { transactionEventsXdr: [], contractEventsXdr: [] },
  };

  // FAILED result with properly structured XDR for the mapper
  const failedResult: TransactionLookupResult = {
    status: TransactionStatus.FAILED,
    txHash: validHash,
    ledger: 950,
    createdAt: 1234567800,
    applicationOrder: 1,
    failureReason: "Transaction failed: txBadAuth",
    events: { transactionEventsXdr: [], contractEventsXdr: [] },
  };

  const notFoundResult: TransactionLookupResult = {
    status: TransactionStatus.NOT_FOUND,
    txHash: validHash,
    latestLedger: 1000,
    oldestLedger: 500,
    oldestLedgerCloseTime: 1234567000,
  };

  // SDK response objects that the mapper expects
  const sdkSuccessResponse = {
    status: "SUCCESS" as const,
    txHash: validHash,
    latestLedger: 1000,
    latestLedgerCloseTime: 1234567890,
    oldestLedger: 500,
    oldestLedgerCloseTime: 1234567000,
    ledger: 950,
    createdAt: 1234567800,
    applicationOrder: 1,
    feeBump: false,
    envelopeXdr: {} as any,
    resultXdr: {} as any,
    resultMetaXdr: {} as any,
    returnValue: undefined,
    events: { transactionEventsXdr: [], contractEventsXdr: [] },
  };

  const sdkFailedResponse = {
    status: "FAILED" as const,
    txHash: validHash,
    latestLedger: 1000,
    latestLedgerCloseTime: 1234567890,
    oldestLedger: 500,
    oldestLedgerCloseTime: 1234567000,
    ledger: 950,
    createdAt: 1234567800,
    applicationOrder: 1,
    feeBump: false,
    envelopeXdr: {} as any,
    resultXdr: {
      result: () => ({ switch: () => ({ name: "txBadAuth" }) }),
    } as any,
    resultMetaXdr: {} as any,
    events: { transactionEventsXdr: [], contractEventsXdr: [] },
  };

  const sdkNotFoundResponse = {
    status: "NOT_FOUND" as const,
    txHash: validHash,
    latestLedger: 1000,
    latestLedgerCloseTime: 1234567890,
    oldestLedger: 500,
    oldestLedgerCloseTime: 1234567000,
  };

  let client: RpcClient;
  let mockGetTransaction: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.useFakeTimers();

    // Create a real RpcClient (with mocked SDK)
    client = new RpcClient(validRpcConfig);

    // Get access to the mocked SDK server's getTransaction
    const sdkServer = client.getSdkServer();
    mockGetTransaction = sdkServer.getTransaction as ReturnType<typeof vi.fn>;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("constructor and configuration", () => {
    it("creates a monitor with default config", () => {
      const monitor = new TransactionMonitor(client);

      expect(monitor.getConfig()).toEqual({
        pollIntervalMs: 1000,
        timeoutMs: 60_000,
        maxAttempts: Number.MAX_SAFE_INTEGER,
      });
    });

    it("accepts custom pollIntervalMs", () => {
      const monitor = new TransactionMonitor(client, { pollIntervalMs: 500 });

      expect(monitor.getConfig().pollIntervalMs).toBe(500);
    });

    it("accepts custom timeoutMs", () => {
      const monitor = new TransactionMonitor(client, { timeoutMs: 30_000 });

      expect(monitor.getConfig().timeoutMs).toBe(30_000);
    });

    it("accepts custom maxAttempts", () => {
      const monitor = new TransactionMonitor(client, { maxAttempts: 10 });

      expect(monitor.getConfig().maxAttempts).toBe(10);
    });

    it("validates pollIntervalMs must be positive integer", () => {
      expect(() => new TransactionMonitor(client, { pollIntervalMs: 0 })).toThrow(TypeError);
      expect(() => new TransactionMonitor(client, { pollIntervalMs: -1 })).toThrow(TypeError);
      expect(() => new TransactionMonitor(client, { pollIntervalMs: 1.5 })).toThrow(TypeError);
    });

    it("validates timeoutMs must be positive integer", () => {
      expect(() => new TransactionMonitor(client, { timeoutMs: 0 })).toThrow(TypeError);
      expect(() => new TransactionMonitor(client, { timeoutMs: -1 })).toThrow(TypeError);
    });

    it("validates maxAttempts must be positive integer", () => {
      expect(() => new TransactionMonitor(client, { maxAttempts: 0 })).toThrow(TypeError);
      expect(() => new TransactionMonitor(client, { maxAttempts: -1 })).toThrow(TypeError);
      expect(() => new TransactionMonitor(client, { maxAttempts: 1.5 })).toThrow(TypeError);
    });

    it("validates pollIntervalMs cannot exceed timeoutMs", () => {
      expect(() => new TransactionMonitor(client, { pollIntervalMs: 5000, timeoutMs: 1000 })).toThrow(TypeError);
    });

    it("returns the underlying client", () => {
      const monitor = new TransactionMonitor(client);

      expect(monitor.getClient()).toBe(client);
    });
  });

  describe("createTransactionMonitor", () => {
    it("creates a monitor with a new RpcClient", () => {
      const monitor = createTransactionMonitor(validRpcConfig);

      expect(monitor).toBeInstanceOf(TransactionMonitor);
      expect(monitor.getClient()).toBeInstanceOf(RpcClient);
    });

    it("accepts monitor config", () => {
      const monitor = createTransactionMonitor(validRpcConfig, { timeoutMs: 5000 });

      expect(monitor.getConfig().timeoutMs).toBe(5000);
    });
  });

  describe("waitForTransaction - SUCCESS", () => {
    it("returns immediately on first SUCCESS", async () => {
      mockGetTransaction.mockResolvedValue(sdkSuccessResponse);
      const monitor = new TransactionMonitor(client, { pollIntervalMs: 1000, timeoutMs: 60_000 });

      const result = await monitor.waitForTransaction(validHash);

      expect(result).toEqual(successResult);
      expect(mockGetTransaction).toHaveBeenCalledTimes(1);
    });

    it("returns SUCCESS after multiple NOT_FOUND responses", async () => {
      mockGetTransaction
        .mockResolvedValueOnce(sdkNotFoundResponse)
        .mockResolvedValueOnce(sdkNotFoundResponse)
        .mockResolvedValue(sdkSuccessResponse);

      const monitor = new TransactionMonitor(client, { pollIntervalMs: 1000, timeoutMs: 60_000 });

      const promise = monitor.waitForTransaction(validHash);
      await vi.advanceTimersByTimeAsync(2500);
      const result = await promise;

      expect(result).toEqual(successResult);
      expect(mockGetTransaction).toHaveBeenCalledTimes(3);
    });
  });

  describe("waitForTransaction - FAILED", () => {
    it("returns immediately on first FAILED", async () => {
      mockGetTransaction.mockResolvedValue(sdkFailedResponse);
      const monitor = new TransactionMonitor(client, { pollIntervalMs: 1000, timeoutMs: 60_000 });

      const result = await monitor.waitForTransaction(validHash);

      expect(result).toEqual(failedResult);
      expect(mockGetTransaction).toHaveBeenCalledTimes(1);
    });

    it("returns FAILED after multiple NOT_FOUND responses", async () => {
      mockGetTransaction
        .mockResolvedValueOnce(sdkNotFoundResponse)
        .mockResolvedValue(sdkFailedResponse);

      const monitor = new TransactionMonitor(client, { pollIntervalMs: 1000, timeoutMs: 60_000 });

      const promise = monitor.waitForTransaction(validHash);
      await vi.advanceTimersByTimeAsync(1500);
      const result = await promise;

      expect(result).toEqual(failedResult);
      expect(mockGetTransaction).toHaveBeenCalledTimes(2);
    });
  });

  // Helper to test timeout/maxAttempts errors with proper promise handling
  async function testTimeoutOrMaxAttempts(
    monitor: TransactionMonitor,
    advanceMs: number,
    expectedError: new (...args: any[]) => Error
  ) {
    // Start the promise and immediately attach a catch handler
    const promise = monitor.waitForTransaction(validHash);
    const errorPromise = promise.then(
      () => { throw new Error("Expected promise to reject"); },
      (e) => e
    );
    // Advance timers to trigger the timeout/maxAttempts
    await vi.advanceTimersByTimeAsync(advanceMs);
    // Wait for the error to be caught
    const error = await errorPromise;
    expect(error).toBeInstanceOf(expectedError);
    return error;
  }

  describe("waitForTransaction - timeout", () => {
    it("throws MonitorTimeoutError when transaction stays NOT_FOUND until timeout", async () => {
      mockGetTransaction.mockResolvedValue(sdkNotFoundResponse);

      const monitor = new TransactionMonitor(client, { pollIntervalMs: 1000, timeoutMs: 5000 });

      const error = await testTimeoutOrMaxAttempts(monitor, 6000, MonitorTimeoutError);

      expect(error.txHash).toBe(validHash);
      expect(error.timeoutMs).toBe(5000);
      expect(error.attempts).toBeGreaterThan(0);
      expect(error.lastResult?.status).toBe(TransactionStatus.NOT_FOUND);
    });

    it("throws MonitorTimeoutError with correct attempt count", async () => {
      mockGetTransaction.mockResolvedValue(sdkNotFoundResponse);

      const monitor = new TransactionMonitor(client, { pollIntervalMs: 1000, timeoutMs: 3500 });

      const error = await testTimeoutOrMaxAttempts(monitor, 4000, MonitorTimeoutError);

      expect(error.attempts).toBe(4);
    });

    it("does not fabricate PENDING from NOT_FOUND on timeout", async () => {
      mockGetTransaction.mockResolvedValue(sdkNotFoundResponse);

      const monitor = new TransactionMonitor(client, { pollIntervalMs: 1000, timeoutMs: 2000 });

      const error = await testTimeoutOrMaxAttempts(monitor, 3000, MonitorTimeoutError);

      expect(error.lastResult?.status).toBe(TransactionStatus.NOT_FOUND);
    });
  });

  describe("waitForTransaction - maxAttempts", () => {
    it("throws MonitorMaxAttemptsError when maxAttempts reached", async () => {
      mockGetTransaction.mockResolvedValue(sdkNotFoundResponse);

      const monitor = new TransactionMonitor(client, { pollIntervalMs: 1000, timeoutMs: 60_000, maxAttempts: 3 });

      const error = await testTimeoutOrMaxAttempts(monitor, 5000, MonitorMaxAttemptsError);

      expect(error).toBeInstanceOf(MonitorMaxAttemptsError);
      expect(error.txHash).toBe(validHash);
      expect(error.maxAttempts).toBe(3);
      expect(error.lastResult?.status).toBe(TransactionStatus.NOT_FOUND);
    });

    it("stops at maxAttempts even if timeout not reached", async () => {
      mockGetTransaction.mockResolvedValue(sdkNotFoundResponse);

      const monitor = new TransactionMonitor(client, { pollIntervalMs: 1000, timeoutMs: 60_000, maxAttempts: 2 });

      const error = await testTimeoutOrMaxAttempts(monitor, 5000, MonitorMaxAttemptsError);

      expect(error).toBeInstanceOf(MonitorMaxAttemptsError);
      expect(mockGetTransaction).toHaveBeenCalledTimes(2);
    });
  });

  describe("waitForTransaction - error propagation", () => {
    it("propagates RpcConnectionError without retry", async () => {
      const networkError = new NetworkError("Connection refused");
      mockGetTransaction.mockRejectedValue(networkError);

      const monitor = new TransactionMonitor(client, { pollIntervalMs: 1000, timeoutMs: 60_000 });

      await expect(monitor.waitForTransaction(validHash)).rejects.toThrow(RpcConnectionError);
      expect(mockGetTransaction).toHaveBeenCalledTimes(1);
    });

    it("propagates RpcRequestError (bad response) without retry", async () => {
      const badResponseError = new BadResponseError("Invalid response", {} as any);
      mockGetTransaction.mockRejectedValue(badResponseError);

      const monitor = new TransactionMonitor(client, { pollIntervalMs: 1000, timeoutMs: 60_000 });

      await expect(monitor.waitForTransaction(validHash)).rejects.toThrow(RpcRequestError);
      expect(mockGetTransaction).toHaveBeenCalledTimes(1);
    });

    it("propagates RpcRequestError (bad request) without retry", async () => {
      const badRequestError = new BadRequestError("Bad request", {} as any);
      mockGetTransaction.mockRejectedValue(badRequestError);

      const monitor = new TransactionMonitor(client, { pollIntervalMs: 1000, timeoutMs: 60_000 });

      await expect(monitor.waitForTransaction(validHash)).rejects.toThrow(RpcRequestError);
      expect(mockGetTransaction).toHaveBeenCalledTimes(1);
    });

    it("propagates RpcError without retry", async () => {
      const unknownError = new Error("Something weird");
      mockGetTransaction.mockRejectedValue(unknownError);

      const monitor = new TransactionMonitor(client, { pollIntervalMs: 1000, timeoutMs: 60_000 });

      await expect(monitor.waitForTransaction(validHash)).rejects.toThrow(RpcError);
      expect(mockGetTransaction).toHaveBeenCalledTimes(1);
    });
  });

  describe("waitForTransaction - validation", () => {
    it("throws TypeError for empty hash", async () => {
      const monitor = new TransactionMonitor(client);

      await expect(monitor.waitForTransaction("")).rejects.toThrow(TypeError);
      await expect(monitor.waitForTransaction("   ")).rejects.toThrow(TypeError);
    });

    it("throws TypeError for non-string hash", async () => {
      const monitor = new TransactionMonitor(client);

      // @ts-expect-error - testing invalid input
      await expect(monitor.waitForTransaction(null)).rejects.toThrow(TypeError);
      // @ts-expect-error - testing invalid input
      await expect(monitor.waitForTransaction(123)).rejects.toThrow(TypeError);
    });
  });

  describe("polling stops after terminal result", () => {
    it("does not poll again after SUCCESS", async () => {
      mockGetTransaction.mockResolvedValue(sdkSuccessResponse);

      const monitor = new TransactionMonitor(client, { pollIntervalMs: 1000, timeoutMs: 60_000 });

      const result = await monitor.waitForTransaction(validHash);

      expect(result).toEqual(successResult);
      expect(mockGetTransaction).toHaveBeenCalledTimes(1);
    });

    it("does not poll again after FAILED", async () => {
      mockGetTransaction.mockResolvedValue(sdkFailedResponse);

      const monitor = new TransactionMonitor(client, { pollIntervalMs: 1000, timeoutMs: 60_000 });

      const result = await monitor.waitForTransaction(validHash);

      expect(result).toEqual(failedResult);
      expect(mockGetTransaction).toHaveBeenCalledTimes(1);
    });
  });

  describe("MonitorTimeoutError", () => {
    it("has correct properties", () => {
      const error = new MonitorTimeoutError("timeout", {
        txHash: validHash,
        timeoutMs: 5000,
        attempts: 5,
        lastResult: notFoundResult,
      });

      expect(error.name).toBe("MonitorTimeoutError");
      expect(error.message).toBe("timeout");
      expect(error.txHash).toBe(validHash);
      expect(error.timeoutMs).toBe(5000);
      expect(error.attempts).toBe(5);
      expect(error.lastResult).toEqual(notFoundResult);
    });
  });

  describe("MonitorMaxAttemptsError", () => {
    it("has correct properties", () => {
      const error = new MonitorMaxAttemptsError("max attempts", {
        txHash: validHash,
        maxAttempts: 10,
        lastResult: notFoundResult,
      });

      expect(error.name).toBe("MonitorMaxAttemptsError");
      expect(error.message).toBe("max attempts");
      expect(error.txHash).toBe(validHash);
      expect(error.maxAttempts).toBe(10);
      expect(error.lastResult).toEqual(notFoundResult);
    });
  });
});