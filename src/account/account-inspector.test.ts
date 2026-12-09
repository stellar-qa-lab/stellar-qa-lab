/**
 * Account Inspector Tests
 *
 * Verifies account inspection behavior, error handling,
 * and balance decimal precision.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  BadRequestError,
  BadResponseError,
  NetworkError,
  NotFoundError,
} from "@stellar/stellar-sdk";
import { RpcClient, RpcConnectionError, RpcRequestError, RpcError } from "../rpc/client.js";
import { AccountInspector, createAccountInspector } from "./account-inspector.js";
import { AccountStatus, accountExists, accountNotFound } from "./types.js";

// Use vi.hoisted to create mocks before the module is imported
const { mockGetAccountEntry, mockGetLatestLedger, mockGetAccount, mockGetAssetBalance, mockGetHealth, mockGetNetwork } =
  vi.hoisted(() => ({
    mockGetAccountEntry: vi.fn(),
    mockGetLatestLedger: vi.fn(),
    mockGetAccount: vi.fn(),
    mockGetAssetBalance: vi.fn(),
    mockGetHealth: vi.fn(),
    mockGetNetwork: vi.fn().mockResolvedValue({
      protocolVersion: "20",
      friendbotUrl: "https://friendbot.stellar.org",
      passphrase: "Test SDF Network ; September 2015",
    }),
  }));

// Mock the SDK's rpc module with a proper class mock, preserving original exports
vi.mock("@stellar/stellar-sdk/rpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@stellar/stellar-sdk/rpc")>();
  class MockServer {
    getAccountEntry = mockGetAccountEntry;
    getLatestLedger = mockGetLatestLedger;
    getAccount = mockGetAccount;
    getAssetBalance = mockGetAssetBalance;
    getHealth = mockGetHealth;
    getNetwork = mockGetNetwork;
  }

  return {
    ...actual,
    Server: MockServer,
  };
});

const TEST_PUBLIC_KEY = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const TEST_MUXED_KEY =
  "MA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJVAAAAAAAAAAAAAJLK";

function makeAccountEntry(overrides?: {
  balance?: string;
  seqNum?: string;
}): { balance: () => { toString: () => string }; seqNum: () => { toString: () => string } } {
  const balance = overrides?.balance ?? "10000000";
  const seqNum = overrides?.seqNum ?? "1234567890";
  return {
    balance: () => ({ toString: () => balance }),
    seqNum: () => ({ toString: () => seqNum }),
  };
}

function makeNetworkError(message: string): NetworkError {
  return new NetworkError(message, { message } as unknown as Response);
}

function makeBadRequestError(message: string): BadRequestError {
  const response = { status: 400, statusText: "Bad Request", url: "https://example.com" };
  const err = new BadRequestError(message, { message } as never, response as never);
  // Ensure the shape our mapper reads is present (SDK stores constructor arg as response).
  (err as unknown as { response: { status: number } }).response = response;
  return err;
}

function makeBadResponseError(message: string): BadResponseError {
  const response = { status: 500, statusText: "Server Error", url: "https://example.com" };
  const err = new BadResponseError(message, { message } as never, response as never);
  (err as unknown as { response: { status: number } }).response = response;
  return err;
}

function makeNotFoundError(message: string): NotFoundError {
  const response = { status: 404, statusText: "Not Found", url: "https://example.com" };
  return new NotFoundError(message, { message } as never, response as never);
}

describe("AccountInspector", () => {
  let client: RpcClient;
  let inspector: AccountInspector;

  beforeEach(() => {
    vi.clearAllMocks();
    client = new RpcClient({ serverUrl: "https://example.com" });
    inspector = new AccountInspector(client, {
      networkPassphrase: "Test SDF Network ; September 2015",
    });

    mockGetLatestLedger.mockResolvedValue({
      id: "ledger-id",
      protocolVersion: 21,
      sequence: 12345678,
    });
    mockGetHealth.mockResolvedValue({
      status: "healthy",
      latestLedger: 12345678,
      oldestLedger: 1,
      ledgerRetentionWindow: 1000,
    });
  });

  describe("constructor and config", () => {
    it("creates an inspector with default config", () => {
      expect(new AccountInspector(client)).toBeInstanceOf(AccountInspector);
    });

    it("accepts custom networkPassphrase", () => {
      const customInspector = new AccountInspector(client, {
        networkPassphrase: "Public Global Stellar Network ; September 2015",
      });
      expect(customInspector).toBeInstanceOf(AccountInspector);
    });

    it("rejects invalid networkPassphrase", () => {
      expect(() => new AccountInspector(client, { networkPassphrase: "   " })).toThrow(TypeError);
    });
  });

  describe("public key validation", () => {
    it("accepts a valid G-address", async () => {
      mockGetAccountEntry.mockResolvedValue(makeAccountEntry());

      const result = await inspector.getAccount(TEST_PUBLIC_KEY);

      expect(result.publicKey).toBe(TEST_PUBLIC_KEY);
      expect(mockGetAccountEntry).toHaveBeenCalledWith(TEST_PUBLIC_KEY);
    });

    it("trims a valid G-address before use", async () => {
      mockGetAccountEntry.mockResolvedValue(makeAccountEntry());

      const result = await inspector.getAccount(`  ${TEST_PUBLIC_KEY}  `);

      expect(result.publicKey).toBe(TEST_PUBLIC_KEY);
      expect(mockGetAccountEntry).toHaveBeenCalledWith(TEST_PUBLIC_KEY);
    });

    it("rejects an invalid public key", async () => {
      await expect(inspector.getAccount("not-a-key")).rejects.toThrow(TypeError);
      await expect(inspector.getAccount("not-a-key")).rejects.toThrow(
        "Invalid Stellar public key format"
      );
      expect(mockGetAccountEntry).not.toHaveBeenCalled();
      expect(mockGetLatestLedger).not.toHaveBeenCalled();
    });

    it("rejects a muxed (M...) address with a clear unsupported error", async () => {
      await expect(inspector.getAccount(TEST_MUXED_KEY)).rejects.toThrow(TypeError);
      await expect(inspector.getAccount(TEST_MUXED_KEY)).rejects.toThrow(
        "Muxed accounts (M...) are not supported by getAccount()"
      );
      expect(mockGetAccountEntry).not.toHaveBeenCalled();
      expect(mockGetLatestLedger).not.toHaveBeenCalled();
    });

    it("rejects empty, null, and non-string values", async () => {
      await expect(inspector.getAccount("")).rejects.toThrow(TypeError);
      await expect(inspector.getAccount(null as unknown as string)).rejects.toThrow(TypeError);
      await expect(inspector.getAccount(123 as unknown as string)).rejects.toThrow(TypeError);
    });
  });

  describe("getAccount - account exists with native balance", () => {
    it("returns EXISTS with sequence number and native XLM balance from getAccountEntry()", async () => {
      mockGetAccountEntry.mockResolvedValue(
        makeAccountEntry({ balance: "10000000", seqNum: "987654321" })
      );

      const result = await inspector.getAccount(TEST_PUBLIC_KEY);

      expect(accountExists(result)).toBe(true);
      expect(result).toEqual({
        status: AccountStatus.EXISTS,
        publicKey: TEST_PUBLIC_KEY,
        sequenceNumber: "987654321",
        nativeBalance: {
          stroops: "10000000",
          xlm: "1.0",
          ledger: 12345678,
        },
        retrievedAtLedger: 12345678,
      });
      expect(mockGetAccountEntry).toHaveBeenCalledTimes(1);
      expect(mockGetAccountEntry).toHaveBeenCalledWith(TEST_PUBLIC_KEY);
      expect(mockGetHealth).toHaveBeenCalledTimes(1);
      expect(mockGetLatestLedger).not.toHaveBeenCalled();
      expect(mockGetAssetBalance).not.toHaveBeenCalled();
      expect(mockGetAccount).not.toHaveBeenCalled();
    });

    it("uses latest ledger context for the result", async () => {
      mockGetHealth.mockResolvedValue({
        status: "healthy",
        latestLedger: 999,
        oldestLedger: 1,
        ledgerRetentionWindow: 1000,
      });
      mockGetAccountEntry.mockResolvedValue(makeAccountEntry({ balance: "1" }));

      const result = await inspector.getAccount(TEST_PUBLIC_KEY);

      expect(result.status).toBe(AccountStatus.EXISTS);
      if (result.status === AccountStatus.EXISTS) {
        expect(result.nativeBalance.ledger).toBe(999);
      }
      expect(result.retrievedAtLedger).toBe(999);
    });
  });

  describe("getAccount - stroops to XLM precision", () => {
    it.each([
      ["0", "0.0"],
      ["1", "0.0000001"],
      ["10", "0.000001"],
      ["5000000", "0.5"],
      ["9999999", "0.9999999"],
      ["10000000", "1.0"],
      ["12345678", "1.2345678"],
      ["100000000", "10.0"],
      ["9223372036854775807", "922337203685.4775807"],
    ])("converts %s stroops to %s XLM", async (stroops, xlm) => {
      mockGetAccountEntry.mockResolvedValue(makeAccountEntry({ balance: stroops }));

      const result = await inspector.getAccount(TEST_PUBLIC_KEY);

      expect(result.status).toBe(AccountStatus.EXISTS);
      if (result.status === AccountStatus.EXISTS) {
        expect(result.nativeBalance.stroops).toBe(stroops);
        expect(result.nativeBalance.xlm).toBe(xlm);
      }
    });
  });

  describe("getAccount - account does not exist", () => {
    it("returns NOT_FOUND when getAccountEntry() reports account missing", async () => {
      mockGetAccountEntry.mockRejectedValue(new Error(`Account not found: ${TEST_PUBLIC_KEY}`));

      const result = await inspector.getAccount(TEST_PUBLIC_KEY);

      expect(accountNotFound(result)).toBe(true);
      expect(result).toEqual({
        status: AccountStatus.NOT_FOUND,
        publicKey: TEST_PUBLIC_KEY,
        retrievedAtLedger: 12345678,
      });
      expect(mockGetAssetBalance).not.toHaveBeenCalled();
    });

    it("returns NOT_FOUND with latest ledger context", async () => {
      mockGetHealth.mockResolvedValue({
        status: "healthy",
        latestLedger: 42,
        oldestLedger: 1,
        ledgerRetentionWindow: 1000,
      });
      mockGetAccountEntry.mockRejectedValue(new Error(`Account not found: ${TEST_PUBLIC_KEY}`));

      const result = await inspector.getAccount(TEST_PUBLIC_KEY);

      expect(result.status).toBe(AccountStatus.NOT_FOUND);
      expect(result.retrievedAtLedger).toBe(42);
    });
  });

  describe("getAccount - error propagation", () => {
    it("maps SDK NetworkError to RpcConnectionError and preserves cause", async () => {
      const cause = makeNetworkError("fetch failed");
      mockGetAccountEntry.mockRejectedValue(cause);

      const err = await inspector.getAccount(TEST_PUBLIC_KEY).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(RpcConnectionError);
      expect((err as RpcConnectionError).message).toMatch(/RPC getAccount failed/);
      expect((err as RpcConnectionError).cause).toBe(cause);
      expect((err as RpcConnectionError).serverUrl).toBe("https://example.com");
    });

    it("maps SDK BadRequestError to RpcRequestError and preserves cause/status", async () => {
      const cause = makeBadRequestError("bad request");
      mockGetAccountEntry.mockRejectedValue(cause);

      const err = await inspector.getAccount(TEST_PUBLIC_KEY).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(RpcRequestError);
      expect((err as RpcRequestError).cause).toBe(cause);
      expect((err as RpcRequestError).statusCode).toBe(400);
    });

    it("maps SDK BadResponseError to RpcRequestError and preserves cause", async () => {
      const cause = makeBadResponseError("bad response");
      mockGetAccountEntry.mockRejectedValue(cause);

      const err = await inspector.getAccount(TEST_PUBLIC_KEY).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(RpcRequestError);
      expect((err as RpcRequestError).cause).toBe(cause);
      expect((err as RpcRequestError).statusCode).toBe(500);
    });

    it("maps SDK NotFoundError to RpcRequestError (not account NOT_FOUND) and preserves cause", async () => {
      // A transport/resource 404 from RPC is different from "account not found" ledger absence.
      const cause = makeNotFoundError("endpoint missing");
      mockGetAccountEntry.mockRejectedValue(cause);

      const err = await inspector.getAccount(TEST_PUBLIC_KEY).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(RpcRequestError);
      expect((err as RpcRequestError).cause).toBe(cause);
      expect((err as RpcRequestError).statusCode).toBe(404);
    });

    it("maps unexpected Error to RpcError and preserves cause", async () => {
      const cause = new Error("something weird");
      mockGetAccountEntry.mockRejectedValue(cause);

      const err = await inspector.getAccount(TEST_PUBLIC_KEY).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(RpcError);
      expect((err as RpcError).message).toBe("RPC getAccount failed unexpectedly: something weird");
      expect((err as RpcError).cause).toBe(cause);
    });

    it("maps non-Error throw to RpcError", async () => {
      mockGetAccountEntry.mockRejectedValue("boom");

      const err = await inspector.getAccount(TEST_PUBLIC_KEY).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(RpcError);
      expect((err as RpcError).message).toBe("RPC getAccount failed unexpectedly: boom");
      expect((err as RpcError).cause).toBeInstanceOf(Error);
    });

    it("maps health (ledger-context) request failures to library-owned errors and preserves cause", async () => {
      const cause = makeNetworkError("ledger fetch failed");
      mockGetHealth.mockRejectedValue(cause);

      const err = await inspector.getAccount(TEST_PUBLIC_KEY).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(RpcConnectionError);
      expect((err as RpcConnectionError).cause).toBe(cause);
      expect(mockGetAccountEntry).not.toHaveBeenCalled();
    });
  });

  describe("getAccount - health ledger metadata validation", () => {
    it("accepts a healthy status with valid latestLedger (contextual metadata, not atomic snapshot)", async () => {
      mockGetHealth.mockResolvedValue({
        status: "healthy",
        latestLedger: 555,
        oldestLedger: 1,
        ledgerRetentionWindow: 1000,
      });
      mockGetAccountEntry.mockResolvedValue(makeAccountEntry({ balance: "10000000", seqNum: "7" }));

      const result = await inspector.getAccount(TEST_PUBLIC_KEY);

      expect(result.status).toBe(AccountStatus.EXISTS);
      // retrievedAtLedger is the health-reported latest ledger (context only).
      expect(result.retrievedAtLedger).toBe(555);
      if (result.status === AccountStatus.EXISTS) {
        expect(result.nativeBalance.ledger).toBe(555);
      }
      // No claim/assertion that 555 is the exact ledger of the account entry read.
    });

    it("throws RpcError when health status is missing or malformed", async () => {
      const badStatuses: unknown[] = [undefined, null, "", "HEALTHY", "unhealthy", 123, false];
      for (const badStatus of badStatuses) {
        vi.clearAllMocks();
        mockGetHealth.mockResolvedValue({
          status: badStatus,
          latestLedger: 555,
          oldestLedger: 1,
          ledgerRetentionWindow: 1000,
        } as unknown as { status: "healthy"; latestLedger: number; oldestLedger: number; ledgerRetentionWindow: number });
        mockGetAccountEntry.mockResolvedValue(makeAccountEntry());

        const err = await inspector.getAccount(TEST_PUBLIC_KEY).catch((e: unknown) => e);
        expect(err).toBeInstanceOf(RpcError);
        expect((err as RpcError).message).toContain("non-healthy status");
        expect((err as RpcError).message).toContain(String(badStatus));
        expect(mockGetAccountEntry).not.toHaveBeenCalled();
      }
    });

    it("does not call getAccountEntry when health status is not healthy (runtime-defensive)", async () => {
      // Contract documents "healthy"; this guards runtime/malformed responses defensively.
      mockGetHealth.mockResolvedValue({
        status: "degraded",
        latestLedger: 999,
        oldestLedger: 1,
        ledgerRetentionWindow: 1000,
      } as unknown as { status: "healthy"; latestLedger: number; oldestLedger: number; ledgerRetentionWindow: number });

      await expect(inspector.getAccount(TEST_PUBLIC_KEY)).rejects.toBeInstanceOf(RpcError);
      expect(mockGetAccountEntry).not.toHaveBeenCalled();
    });

    it("throws RpcError when health response is missing latestLedger", async () => {
      mockGetHealth.mockResolvedValue({
        status: "healthy",
        oldestLedger: 1,
        ledgerRetentionWindow: 1000,
      } as unknown as { status: "healthy"; latestLedger: number; oldestLedger: number; ledgerRetentionWindow: number });
      mockGetAccountEntry.mockResolvedValue(makeAccountEntry());

      const err = await inspector.getAccount(TEST_PUBLIC_KEY).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(RpcError);
      expect((err as RpcError).message).toMatch(/invalid health metadata/);
      expect(mockGetAccountEntry).not.toHaveBeenCalled();
    });

    it("throws RpcError when latestLedger is not a non-negative integer", async () => {
      const badValues: unknown[] = [null, undefined, -1, 1.5, "123", Number.NaN, Infinity];
      for (const bad of badValues) {
        vi.clearAllMocks();
        mockGetHealth.mockResolvedValue({
          status: "healthy",
          latestLedger: bad,
          oldestLedger: 1,
          ledgerRetentionWindow: 1000,
        } as unknown as { status: "healthy"; latestLedger: number; oldestLedger: number; ledgerRetentionWindow: number });
        mockGetAccountEntry.mockResolvedValue(makeAccountEntry());

        const err = await inspector.getAccount(TEST_PUBLIC_KEY).catch((e: unknown) => e);
        expect(err).toBeInstanceOf(RpcError);
        expect((err as RpcError).message).toMatch(/invalid health metadata/);
        expect(mockGetAccountEntry).not.toHaveBeenCalled();
      }
    });
  });

  describe("getNativeBalance", () => {
    it("returns native XLM balance string when account exists", async () => {
      mockGetAccountEntry.mockResolvedValue(makeAccountEntry({ balance: "10000000" }));

      const balance = await inspector.getNativeBalance(TEST_PUBLIC_KEY);

      expect(balance).toBe("1.0");
      expect(mockGetAssetBalance).not.toHaveBeenCalled();
    });

    it("returns null when account does not exist", async () => {
      mockGetAccountEntry.mockRejectedValue(new Error(`Account not found: ${TEST_PUBLIC_KEY}`));

      const balance = await inspector.getNativeBalance(TEST_PUBLIC_KEY);

      expect(balance).toBeNull();
    });

    it("propagates RPC errors", async () => {
      mockGetAccountEntry.mockRejectedValue(makeNetworkError("offline"));

      await expect(inspector.getNativeBalance(TEST_PUBLIC_KEY)).rejects.toBeInstanceOf(
        RpcConnectionError
      );
    });

    it("rejects invalid public keys with TypeError", async () => {
      await expect(inspector.getNativeBalance("bad")).rejects.toThrow(TypeError);
    });
  });

  describe("getClient", () => {
    it("returns the configured RpcClient", () => {
      expect(inspector.getClient()).toBe(client);
    });
  });

  describe("createAccountInspector factory", () => {
    it("creates AccountInspector with RpcClient", () => {
      const created = createAccountInspector({ serverUrl: "https://example.com" });
      expect(created).toBeInstanceOf(AccountInspector);
      expect(created.getClient()).toBeInstanceOf(RpcClient);
    });

    it("passes inspector config through", () => {
      const created = createAccountInspector(
        { serverUrl: "https://example.com" },
        { networkPassphrase: "Test SDF Network ; September 2015" }
      );
      expect(created).toBeInstanceOf(AccountInspector);
    });
  });
});
