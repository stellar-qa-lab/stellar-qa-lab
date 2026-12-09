/**
 * Tests for HealthChecker
 *
 * Verifies health checking behavior, timeout handling, error propagation,
 * configuration validation, and ledger range extraction.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  HealthChecker,
  createHealthChecker,
  HealthCheckTimeoutError,
  type HealthCheckerConfig,
  type HealthCheckResult,
} from "./health-checker.js";
import { RpcClient, RpcConnectionError, RpcRequestError, RpcError, type RpcClientConfig, type HealthInfo } from "../rpc/client.js";
import { NetworkError, BadResponseError, BadRequestError } from "@stellar/stellar-sdk";

// Mock the SDK's rpc module to avoid actual network calls
vi.mock("@stellar/stellar-sdk/rpc", async (importOriginal) => {
  const actual = await importOriginal();

  class MockServer {
    getTransaction = vi.fn();
    getHealth = vi.fn();
  }

  return {
    ...actual,
    Server: MockServer,
  };
});

// Mock timers for controlled time advancement
vi.useFakeTimers();

describe("HealthChecker", () => {
  const validRpcConfig: RpcClientConfig = {
    serverUrl: "https://soroban-testnet.stellar.org",
  };

  const healthySdkResponse = {
    status: "healthy" as const,
    latestLedger: 1000,
    ledgerRetentionWindow: 10000,
    oldestLedger: 500,
  };

  const unhealthySdkResponse = {
    status: "unhealthy" as const,
    latestLedger: 1000,
    ledgerRetentionWindow: 10000,
    oldestLedger: 500,
  };

  let client: RpcClient;
  let mockGetHealth: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.useFakeTimers();

    // Create a real RpcClient (with mocked SDK)
    client = new RpcClient(validRpcConfig);

    // Get access to the mocked SDK server's getHealth
    const sdkServer = client.getSdkServer();
    mockGetHealth = sdkServer.getHealth as ReturnType<typeof vi.fn>;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("constructor and configuration", () => {
    it("creates a health checker with default config", () => {
      const checker = new HealthChecker(client);

      expect(checker.getConfig()).toEqual({
        pollIntervalMs: 1000,
        timeoutMs: 60_000,
      });
    });

    it("accepts custom pollIntervalMs", () => {
      const checker = new HealthChecker(client, { pollIntervalMs: 500 });

      expect(checker.getConfig().pollIntervalMs).toBe(500);
      expect(checker.getConfig().timeoutMs).toBe(60_000);
    });

    it("accepts custom timeoutMs", () => {
      const checker = new HealthChecker(client, { timeoutMs: 30_000 });

      expect(checker.getConfig().timeoutMs).toBe(30_000);
      expect(checker.getConfig().pollIntervalMs).toBe(1000);
    });

    it("validates pollIntervalMs must be positive integer", () => {
      expect(() => new HealthChecker(client, { pollIntervalMs: 0 })).toThrow(TypeError);
      expect(() => new HealthChecker(client, { pollIntervalMs: -1 })).toThrow(TypeError);
      expect(() => new HealthChecker(client, { pollIntervalMs: 1.5 })).toThrow(TypeError);
    });

    it("validates timeoutMs must be positive integer", () => {
      expect(() => new HealthChecker(client, { timeoutMs: 0 })).toThrow(TypeError);
      expect(() => new HealthChecker(client, { timeoutMs: -1 })).toThrow(TypeError);
    });

    it("validates pollIntervalMs cannot exceed timeoutMs", () => {
      expect(() => new HealthChecker(client, { pollIntervalMs: 5000, timeoutMs: 1000 })).toThrow(TypeError);
    });

    it("returns the underlying client", () => {
      const checker = new HealthChecker(client);

      expect(checker.getClient()).toBe(client);
    });
  });

  describe("createHealthChecker", () => {
    it("creates a health checker with a new RpcClient", () => {
      const checker = createHealthChecker(validRpcConfig);

      expect(checker).toBeInstanceOf(HealthChecker);
      expect(checker.getClient()).toBeInstanceOf(RpcClient);
    });

    it("accepts health checker config", () => {
      const checker = createHealthChecker(validRpcConfig, { timeoutMs: 5000 });

      expect(checker.getConfig().timeoutMs).toBe(5000);
    });
  });

  describe("checkHealth", () => {
    it("returns HealthCheckResult with healthy status", async () => {
      mockGetHealth.mockResolvedValue(healthySdkResponse);
      const checker = new HealthChecker(client);

      const result = await checker.checkHealth();

      expect(result.isHealthy).toBe(true);
      expect(result.health.latestLedger).toBe(1000);
      expect(result.health.oldestLedger).toBe(500);
      expect(result.health.ledgerRetentionWindow).toBe(10000);
      expect(result.health.isHealthy).toBe(true);
      expect(typeof result.checkedAt).toBe("number");
      expect(mockGetHealth).toHaveBeenCalledTimes(1);
    });

    it("returns HealthCheckResult with unhealthy status", async () => {
      mockGetHealth.mockResolvedValue(unhealthySdkResponse);
      const checker = new HealthChecker(client);

      const result = await checker.checkHealth();

      expect(result.isHealthy).toBe(false);
      expect(result.health.isHealthy).toBe(false);
    });

    it("propagates RpcConnectionError without wrapping", async () => {
      const networkError = new NetworkError("Connection refused");
      mockGetHealth.mockRejectedValue(networkError);
      const checker = new HealthChecker(client);

      await expect(checker.checkHealth()).rejects.toThrow(RpcConnectionError);
      expect(mockGetHealth).toHaveBeenCalledTimes(1);
    });

    it("propagates RpcRequestError (bad response) without wrapping", async () => {
      const badResponseError = new BadResponseError("Invalid response", {} as any);
      mockGetHealth.mockRejectedValue(badResponseError);
      const checker = new HealthChecker(client);

      await expect(checker.checkHealth()).rejects.toThrow(RpcRequestError);
      expect(mockGetHealth).toHaveBeenCalledTimes(1);
    });

    it("propagates RpcRequestError (bad request) without wrapping", async () => {
      const badRequestError = new BadRequestError("Bad request", {} as any);
      mockGetHealth.mockRejectedValue(badRequestError);
      const checker = new HealthChecker(client);

      await expect(checker.checkHealth()).rejects.toThrow(RpcRequestError);
      expect(mockGetHealth).toHaveBeenCalledTimes(1);
    });

    it("propagates RpcError for unknown errors", async () => {
      const unknownError = new Error("Something weird");
      mockGetHealth.mockRejectedValue(unknownError);
      const checker = new HealthChecker(client);

      await expect(checker.checkHealth()).rejects.toThrow(RpcError);
      expect(mockGetHealth).toHaveBeenCalledTimes(1);
    });

    it("preserves original error as cause", async () => {
      const originalError = new NetworkError("Original cause");
      mockGetHealth.mockRejectedValue(originalError);
      const checker = new HealthChecker(client);

      try {
        await checker.checkHealth();
      } catch (error) {
        expect(error).toBeInstanceOf(RpcConnectionError);
        expect((error as RpcConnectionError).cause).toBe(originalError);
      }
    });
  });

  describe("waitForHealthy - healthy on first check", () => {
    it("returns immediately when first check is healthy", async () => {
      mockGetHealth.mockResolvedValue(healthySdkResponse);
      const checker = new HealthChecker(client, { pollIntervalMs: 1000, timeoutMs: 60_000 });

      const health = await checker.waitForHealthy();

      expect(health.latestLedger).toBe(1000);
      expect(health.oldestLedger).toBe(500);
      expect(health.isHealthy).toBe(true);
      expect(mockGetHealth).toHaveBeenCalledTimes(1);
    });
  });

  describe("waitForHealthy - unhealthy then healthy", () => {
    it("returns healthy after multiple unhealthy responses", async () => {
      mockGetHealth
        .mockResolvedValueOnce(unhealthySdkResponse)
        .mockResolvedValueOnce(unhealthySdkResponse)
        .mockResolvedValue(healthySdkResponse);

      const checker = new HealthChecker(client, { pollIntervalMs: 1000, timeoutMs: 60_000 });

      const promise = checker.waitForHealthy();
      await vi.advanceTimersByTimeAsync(2500);
      const health = await promise;

      expect(health.isHealthy).toBe(true);
      expect(health.latestLedger).toBe(1000);
      expect(mockGetHealth).toHaveBeenCalledTimes(3);
    });

    it("stops polling after becoming healthy", async () => {
      mockGetHealth
        .mockResolvedValueOnce(unhealthySdkResponse)
        .mockResolvedValue(healthySdkResponse);

      const checker = new HealthChecker(client, { pollIntervalMs: 1000, timeoutMs: 60_000 });

      const promise = checker.waitForHealthy();
      await vi.advanceTimersByTimeAsync(1500);
      await promise;

      expect(mockGetHealth).toHaveBeenCalledTimes(2);
    });
  });

  describe("waitForHealthy - timeout", () => {
    // Helper to test timeout with proper promise handling
    async function testTimeout(
      checker: HealthChecker,
      advanceMs: number,
      expectedAttempts: number
    ) {
      const promise = checker.waitForHealthy();
      const errorPromise = promise.then(
        () => { throw new Error("Expected promise to reject"); },
        (e) => e
      );
      await vi.advanceTimersByTimeAsync(advanceMs);
      const error = await errorPromise;
      expect(error).toBeInstanceOf(HealthCheckTimeoutError);
      expect(error.attempts).toBe(expectedAttempts);
      return error;
    }

    it("throws HealthCheckTimeoutError when server stays unhealthy until timeout", async () => {
      mockGetHealth.mockResolvedValue(unhealthySdkResponse);

      const checker = new HealthChecker(client, { pollIntervalMs: 1000, timeoutMs: 5000 });

      const error = await testTimeout(checker, 6000, 5);

      expect(error.timeoutMs).toBe(5000);
      expect(error.attempts).toBe(5);
      expect(error.lastHealth).toBeDefined();
      expect(error.lastHealth?.isHealthy).toBe(false);
    });

    it("throws HealthCheckTimeoutError with correct attempt count", async () => {
      mockGetHealth.mockResolvedValue(unhealthySdkResponse);

      const checker = new HealthChecker(client, { pollIntervalMs: 1000, timeoutMs: 3500 });

      const error = await testTimeout(checker, 4000, 4);

      expect(error.attempts).toBe(4);
    });

    it("includes last health info in timeout error", async () => {
      mockGetHealth.mockResolvedValue(unhealthySdkResponse);

      const checker = new HealthChecker(client, { pollIntervalMs: 1000, timeoutMs: 2000 });

      const error = await testTimeout(checker, 3000, 2);

      expect(error.lastHealth).toBeDefined();
      expect(error.lastHealth?.latestLedger).toBe(1000);
      expect(error.lastHealth?.oldestLedger).toBe(500);
    });
  });

  describe("waitForHealthy - configurable timeout override", () => {
    it("accepts timeoutMs override", async () => {
      mockGetHealth
        .mockResolvedValueOnce(unhealthySdkResponse)
        .mockResolvedValue(healthySdkResponse);

      const checker = new HealthChecker(client, { pollIntervalMs: 1000, timeoutMs: 60_000 });

      const promise = checker.waitForHealthy(5000);
      await vi.advanceTimersByTimeAsync(1500);
      const health = await promise;

      expect(health.isHealthy).toBe(true);
      expect(mockGetHealth).toHaveBeenCalledTimes(2);
    });

    it("validates timeoutMs override must be positive integer", async () => {
      const checker = new HealthChecker(client, { pollIntervalMs: 1000, timeoutMs: 60_000 });

      await expect(checker.waitForHealthy(0)).rejects.toThrow(TypeError);
      await expect(checker.waitForHealthy(-1)).rejects.toThrow(TypeError);
    });
  });

  describe("waitForHealthy - error propagation", () => {
    it("propagates RpcConnectionError without retry", async () => {
      const networkError = new NetworkError("Connection refused");
      mockGetHealth.mockRejectedValue(networkError);

      const checker = new HealthChecker(client, { pollIntervalMs: 1000, timeoutMs: 60_000 });

      await expect(checker.waitForHealthy()).rejects.toThrow(RpcConnectionError);
      expect(mockGetHealth).toHaveBeenCalledTimes(1);
    });

    it("propagates RpcRequestError (bad response) without retry", async () => {
      const badResponseError = new BadResponseError("Invalid response", {} as any);
      mockGetHealth.mockRejectedValue(badResponseError);

      const checker = new HealthChecker(client, { pollIntervalMs: 1000, timeoutMs: 60_000 });

      await expect(checker.waitForHealthy()).rejects.toThrow(RpcRequestError);
      expect(mockGetHealth).toHaveBeenCalledTimes(1);
    });

    it("propagates RpcRequestError (bad request) without retry", async () => {
      const badRequestError = new BadRequestError("Bad request", {} as any);
      mockGetHealth.mockRejectedValue(badRequestError);

      const checker = new HealthChecker(client, { pollIntervalMs: 1000, timeoutMs: 60_000 });

      await expect(checker.waitForHealthy()).rejects.toThrow(RpcRequestError);
      expect(mockGetHealth).toHaveBeenCalledTimes(1);
    });

    it("propagates RpcError for unknown errors without retry", async () => {
      const unknownError = new Error("Something weird");
      mockGetHealth.mockRejectedValue(unknownError);

      const checker = new HealthChecker(client, { pollIntervalMs: 1000, timeoutMs: 60_000 });

      await expect(checker.waitForHealthy()).rejects.toThrow(RpcError);
      expect(mockGetHealth).toHaveBeenCalledTimes(1);
    });
  });

  describe("getLedgerRange", () => {
    it("returns latest and oldest ledger from health response", async () => {
      mockGetHealth.mockResolvedValue(healthySdkResponse);
      const checker = new HealthChecker(client);

      const range = await checker.getLedgerRange();

      expect(range.latest).toBe(1000);
      expect(range.oldest).toBe(500);
      expect(mockGetHealth).toHaveBeenCalledTimes(1);
    });

    it("does not fabricate or substitute ledger values", async () => {
      const customResponse = {
        status: "healthy" as const,
        latestLedger: 42,
        ledgerRetentionWindow: 100,
        oldestLedger: 1,
      };
      mockGetHealth.mockResolvedValue(customResponse);
      const checker = new HealthChecker(client);

      const range = await checker.getLedgerRange();

      expect(range.latest).toBe(42);
      expect(range.oldest).toBe(1);
    });

    it("propagates RpcConnectionError", async () => {
      const networkError = new NetworkError("Connection refused");
      mockGetHealth.mockRejectedValue(networkError);
      const checker = new HealthChecker(client);

      await expect(checker.getLedgerRange()).rejects.toThrow(RpcConnectionError);
    });

    it("propagates RpcRequestError", async () => {
      const badResponseError = new BadResponseError("Invalid response", {} as any);
      mockGetHealth.mockRejectedValue(badResponseError);
      const checker = new HealthChecker(client);

      await expect(checker.getLedgerRange()).rejects.toThrow(RpcRequestError);
    });
  });

  describe("HealthCheckTimeoutError", () => {
    it("has correct properties", () => {
      const lastHealth: HealthInfo = {
        status: "unhealthy",
        latestLedger: 1000,
        ledgerRetentionWindow: 10000,
        oldestLedger: 500,
        isHealthy: false,
      };

      const error = new HealthCheckTimeoutError("timeout", {
        timeoutMs: 5000,
        attempts: 5,
        lastHealth,
      });

      expect(error.name).toBe("HealthCheckTimeoutError");
      expect(error.message).toBe("timeout");
      expect(error.timeoutMs).toBe(5000);
      expect(error.attempts).toBe(5);
      expect(error.lastHealth).toEqual(lastHealth);
    });

    it("works without lastHealth", () => {
      const error = new HealthCheckTimeoutError("timeout", {
        timeoutMs: 5000,
        attempts: 5,
      });

      expect(error.lastHealth).toBeUndefined();
    });
  });
});