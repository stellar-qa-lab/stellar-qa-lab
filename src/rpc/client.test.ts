/**
 * Tests for the RPC Client Wrapper
 *
 * Verifies that the RpcClient correctly wraps the SDK's RpcServer,
 * handles errors properly, and maps responses to library-owned types.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { RpcClient, createRpcClient, RpcConnectionError, RpcRequestError, RpcError, type HealthInfo, type RpcClientConfig } from "./client.js";
import { TransactionStatus, type TransactionLookupResult } from "../transaction/types.js";
import type { Api } from "@stellar/stellar-sdk/rpc";
import { NetworkError, NotFoundError, BadResponseError, BadRequestError } from "@stellar/stellar-sdk";

// Use vi.hoisted to create mocks before the module is imported
const { mockGetTransaction, mockGetHealth } = vi.hoisted(() => ({
  mockGetTransaction: vi.fn(),
  mockGetHealth: vi.fn(),
}));

// Mock the SDK's rpc module with a proper class mock, preserving original exports
vi.mock("@stellar/stellar-sdk/rpc", async (importOriginal) => {
  const actual = await importOriginal();
  class MockServer {
    getTransaction = mockGetTransaction;
    getHealth = mockGetHealth;
  }

  return {
    ...actual,
    Server: MockServer,
  };
});

describe("RpcClient", () => {
  const validConfig: RpcClientConfig = {
    serverUrl: "https://soroban-testnet.stellar.org",
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("constructor", () => {
    it("creates a client with valid HTTPS URL", () => {
      const client = new RpcClient(validConfig);
      expect(client).toBeInstanceOf(RpcClient);
      expect(client.getServerUrl()).toBe(validConfig.serverUrl);
    });

    it("creates a client with allowHttp: true for HTTP URL", () => {
      const config: RpcClientConfig = { serverUrl: "http://localhost:8000", allowHttp: true };
      const client = new RpcClient(config);
      expect(client.getServerUrl()).toBe(config.serverUrl);
    });

    it("allows HTTP for localhost without allowHttp flag", () => {
      const config: RpcClientConfig = { serverUrl: "http://localhost:8000" };
      const client = new RpcClient(config);
      expect(client.getServerUrl()).toBe(config.serverUrl);
    });

    it("allows HTTP for 127.0.0.1 without allowHttp flag", () => {
      const config: RpcClientConfig = { serverUrl: "http://127.0.0.1:8000" };
      const client = new RpcClient(config);
      expect(client.getServerUrl()).toBe(config.serverUrl);
    });

    it("throws for HTTP URL without allowHttp in production", () => {
      const config: RpcClientConfig = { serverUrl: "http://example.com" };
      expect(() => new RpcClient(config)).toThrow(TypeError);
      expect(() => new RpcClient(config)).toThrow("HTTP connections are not allowed");
    });

    it("throws for invalid URL", () => {
      const config: RpcClientConfig = { serverUrl: "not-a-url" };
      expect(() => new RpcClient(config)).toThrow(TypeError);
      expect(() => new RpcClient(config)).toThrow("Invalid server URL");
    });

    it("accepts optional timeout and headers", () => {
      const config: RpcClientConfig = {
        serverUrl: "https://example.com",
        timeout: 5000,
        headers: { "X-Custom": "value" },
      };
      const client = new RpcClient(config);
      expect(client).toBeInstanceOf(RpcClient);
    });
  });

  describe("createRpcClient", () => {
    it("returns a new RpcClient instance", () => {
      const client = createRpcClient(validConfig);
      expect(client).toBeInstanceOf(RpcClient);
    });
  });

  describe("getTransaction", () => {
    const validHash = "a1b2c3d4e5f6789012345678901234567890abcdef1234567890abcdef123456";

    it("returns SUCCESS result for successful transaction", async () => {
      const sdkResponse: Api.GetSuccessfulTransactionResponse = {
        status: "SUCCESS",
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
        events: { transactionEventsXdr: [], contractEventsXdr: [] },
      };

      mockGetTransaction.mockResolvedValue(sdkResponse);

      const client = new RpcClient(validConfig);
      const result = await client.getTransaction(validHash);

      expect(result.status).toBe(TransactionStatus.SUCCESS);
      expect(result.txHash).toBe(validHash);
      expect(result.ledger).toBe(950);
      expect(result.createdAt).toBe(1234567800);
      expect(result.applicationOrder).toBe(1);
    });

    it("returns FAILED result for failed transaction", async () => {
      const sdkResponse: Api.GetFailedTransactionResponse = {
        status: "FAILED",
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

      mockGetTransaction.mockResolvedValue(sdkResponse);

      const client = new RpcClient(validConfig);
      const result = await client.getTransaction(validHash);

      expect(result.status).toBe(TransactionStatus.FAILED);
      expect(result.txHash).toBe(validHash);
      expect(typeof result.failureReason).toBe("string");
      expect(result.failureReason).toContain("txBadAuth");
    });

    it("returns NOT_FOUND result for missing transaction", async () => {
      const sdkResponse: Api.GetMissingTransactionResponse = {
        status: "NOT_FOUND",
        txHash: validHash,
        latestLedger: 1000,
        latestLedgerCloseTime: 1234567890,
        oldestLedger: 500,
        oldestLedgerCloseTime: 1234567000,
      };

      mockGetTransaction.mockResolvedValue(sdkResponse);

      const client = new RpcClient(validConfig);
      const result = await client.getTransaction(validHash);

      expect(result.status).toBe(TransactionStatus.NOT_FOUND);
      expect(result.txHash).toBe(validHash);
      expect(result.latestLedger).toBe(1000);
      expect(result.oldestLedger).toBe(500);
      expect(result.oldestLedgerCloseTime).toBe(1234567000);
      // NOT_FOUND should not have ledger, createdAt, applicationOrder
      expect("ledger" in result).toBe(false);
      expect("createdAt" in result).toBe(false);
      expect("applicationOrder" in result).toBe(false);
    });

    it("throws RpcConnectionError for network errors", async () => {
      const networkError = new NetworkError("Connection refused");
      mockGetTransaction.mockRejectedValue(networkError);

      const client = new RpcClient(validConfig);

      await expect(client.getTransaction(validHash)).rejects.toThrow(RpcConnectionError);
      await expect(client.getTransaction(validHash)).rejects.toThrow("getTransaction failed");
    });

    it("throws RpcRequestError for bad response errors", async () => {
      // BadResponseError extends NetworkError, but we check it first in the error handler
      const badResponseError = new BadResponseError("Invalid response", {} as any);
      mockGetTransaction.mockRejectedValue(badResponseError);

      const client = new RpcClient(validConfig);

      await expect(client.getTransaction(validHash)).rejects.toThrow(RpcRequestError);
      await expect(client.getTransaction(validHash)).rejects.toThrow("getTransaction");
    });

    it("throws RpcRequestError for bad request errors", async () => {
      // BadRequestError extends NetworkError, but we check it first in the error handler
      const badRequestError = new BadRequestError("Bad request", {} as any);
      mockGetTransaction.mockRejectedValue(badRequestError);

      const client = new RpcClient(validConfig);

      await expect(client.getTransaction(validHash)).rejects.toThrow(RpcRequestError);
    });

    it("throws RpcError for unknown errors", async () => {
      const unknownError = new Error("Something weird happened");
      mockGetTransaction.mockRejectedValue(unknownError);

      const client = new RpcClient(validConfig);

      await expect(client.getTransaction(validHash)).rejects.toThrow(RpcError);
    });

    it("validates hash parameter", async () => {
      const client = new RpcClient(validConfig);

      await expect(client.getTransaction("")).rejects.toThrow(TypeError);
      await expect(client.getTransaction("   ")).rejects.toThrow(TypeError);
      // @ts-expect-error - testing invalid input
      await expect(client.getTransaction(null)).rejects.toThrow(TypeError);
      // @ts-expect-error - testing invalid input
      await expect(client.getTransaction(123)).rejects.toThrow(TypeError);
    });

    it("preserves original error as cause", async () => {
      const originalError = new NetworkError("Original cause");
      mockGetTransaction.mockRejectedValue(originalError);

      const client = new RpcClient(validConfig);

      try {
        await client.getTransaction(validHash);
      } catch (error) {
        expect(error).toBeInstanceOf(RpcConnectionError);
        expect((error as RpcConnectionError).cause).toBe(originalError);
      }
    });

    it("includes server URL in error", async () => {
      const networkError = new NetworkError("Connection refused");
      mockGetTransaction.mockRejectedValue(networkError);

      const client = new RpcClient(validConfig);

      try {
        await client.getTransaction(validHash);
      } catch (error) {
        expect((error as RpcConnectionError).serverUrl).toBe(validConfig.serverUrl);
      }
    });
  });

  describe("getHealth", () => {
    it("returns mapped health info", async () => {
      const sdkResponse: Api.GetHealthResponse = {
        status: "healthy",
        latestLedger: 1000,
        ledgerRetentionWindow: 10000,
        oldestLedger: 500,
      };

      mockGetHealth.mockResolvedValue(sdkResponse);

      const client = new RpcClient(validConfig);
      const health = await client.getHealth();

      expect(health.status).toBe("healthy");
      expect(health.latestLedger).toBe(1000);
      expect(health.ledgerRetentionWindow).toBe(10000);
      expect(health.oldestLedger).toBe(500);
      expect(health.isHealthy).toBe(true);
    });

    it("sets isHealthy based on status", async () => {
      const sdkResponse: Api.GetHealthResponse = {
        status: "healthy",
        latestLedger: 1000,
        ledgerRetentionWindow: 10000,
        oldestLedger: 500,
      };

      mockGetHealth.mockResolvedValue(sdkResponse);

      const client = new RpcClient(validConfig);
      const health = await client.getHealth();

      expect(health.isHealthy).toBe(true);
    });

    it("throws RpcConnectionError for network errors", async () => {
      const networkError = new NetworkError("Connection refused");
      mockGetHealth.mockRejectedValue(networkError);

      const client = new RpcClient(validConfig);

      await expect(client.getHealth()).rejects.toThrow(RpcConnectionError);
      await expect(client.getHealth()).rejects.toThrow("getHealth failed");
    });

    it("throws RpcRequestError for bad response errors", async () => {
      const badResponseError = new BadResponseError("Invalid response", {} as any);
      mockGetHealth.mockRejectedValue(badResponseError);

      const client = new RpcClient(validConfig);

      await expect(client.getHealth()).rejects.toThrow(RpcRequestError);
    });

    it("preserves original error as cause", async () => {
      const originalError = new NetworkError("Original cause");
      mockGetHealth.mockRejectedValue(originalError);

      const client = new RpcClient(validConfig);

      try {
        await client.getHealth();
      } catch (error) {
        expect(error).toBeInstanceOf(RpcConnectionError);
        expect((error as RpcConnectionError).cause).toBe(originalError);
      }
    });
  });

  describe("Error classes", () => {
    it("RpcConnectionError has correct properties", () => {
      const cause = new Error("cause");
      const error = new RpcConnectionError("message", cause, "https://example.com");

      expect(error.name).toBe("RpcConnectionError");
      expect(error.message).toBe("message");
      expect(error.cause).toBe(cause);
      expect(error.serverUrl).toBe("https://example.com");
    });

    it("RpcRequestError has correct properties", () => {
      const cause = new Error("cause");
      const error = new RpcRequestError("message", cause, "https://example.com", 400);

      expect(error.name).toBe("RpcRequestError");
      expect(error.message).toBe("message");
      expect(error.cause).toBe(cause);
      expect(error.serverUrl).toBe("https://example.com");
      expect(error.statusCode).toBe(400);
    });

    it("RpcError has correct properties", () => {
      const cause = new Error("cause");
      const error = new RpcError("message", cause, "https://example.com");

      expect(error.name).toBe("RpcError");
      expect(error.message).toBe("message");
      expect(error.cause).toBe(cause);
      expect(error.serverUrl).toBe("https://example.com");
    });
  });

  describe("getSdkServer", () => {
    it("returns the underlying SDK server", () => {
      const client = new RpcClient(validConfig);
      const sdkServer = client.getSdkServer();

      expect(sdkServer).toBeDefined();
      expect(typeof sdkServer.getTransaction).toBe("function");
      expect(typeof sdkServer.getHealth).toBe("function");
    });
  });
});