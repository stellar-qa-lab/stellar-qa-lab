/**
 * Account Inspection Integration Tests
 *
 * Validates AccountInspector against a real Stellar Soroban RPC endpoint.
 * These tests require network access and are opt-in via `npm run test:integration`.
 *
 * Configuration:
 * - STELLAR_RPC_URL: RPC endpoint to test (default: https://soroban-testnet.stellar.org)
 * - STELLAR_TEST_ACCOUNT: optional existing G... account to inspect live
 */

import { describe, it, expect, beforeAll } from "vitest";
import {
  AccountInspector,
  AccountStatus,
  accountExists,
  accountNotFound,
  RpcClient,
} from "../../src/index.js";

const DEFAULT_RPC_URL = "https://soroban-testnet.stellar.org";
const RPC_URL = process.env.STELLAR_RPC_URL ?? DEFAULT_RPC_URL;
const TEST_ACCOUNT = process.env.STELLAR_TEST_ACCOUNT;

// A syntactically valid but extremely unlikely-to-exist account.
// This is a deterministic absent-account fixture (not a real funded account).
const ABSENT_ACCOUNT = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

describe("Account Inspection Integration", () => {
  let inspector: AccountInspector;

  beforeAll(() => {
    if (!RPC_URL) {
      throw new Error("STELLAR_RPC_URL is not set");
    }
    console.log(`[Integration] Using RPC endpoint: ${RPC_URL}`);
    if (TEST_ACCOUNT) {
      console.log(`[Integration] Using STELLAR_TEST_ACCOUNT: ${TEST_ACCOUNT}`);
    } else {
      console.log(
        "[Integration] STELLAR_TEST_ACCOUNT not set; live existing-account assertions will be skipped"
      );
    }

    const client = new RpcClient({ serverUrl: RPC_URL });
    inspector = new AccountInspector(client);
  });

  it("rejects an invalid public key without making an RPC request", async () => {
    const getLatestLedger = (inspector.getClient().getSdkServer() as unknown as { getLatestLedger: () => unknown }).getLatestLedger;
    // Sanity: method exists; we assert via side-effect-free call by using a fresh inspector with a throwing client.
    expect(typeof getLatestLedger).toBe("function");

    const throwingClient = {
      getServerUrl: () => "https://example.invalid",
      getSdkServer: () => ({
        getLatestLedger: () => {
          throw new Error("getLatestLedger should not be called for invalid public key");
        },
        getAccountEntry: () => {
          throw new Error("getAccountEntry should not be called for invalid public key");
        },
      }),
    } as unknown as RpcClient;

    const localInspector = new AccountInspector(throwingClient);
    await expect(localInspector.getAccount("not-a-key")).rejects.toThrow(TypeError);
    await expect(localInspector.getAccount("not-a-key")).rejects.toThrow(
      "Invalid Stellar public key format"
    );
  });

  it("returns NOT_FOUND for a deterministic absent account (or exists if the fixture ever exists)", async () => {
    // The fixture is a valid G... strkey but is not expected to exist.
    // If RPC reports it as existing, we still validate the EXISTS shape.
    const result = await inspector.getAccount(ABSENT_ACCOUNT);

    expect([AccountStatus.EXISTS, AccountStatus.NOT_FOUND]).toContain(result.status);
    expect(result.publicKey).toBe(ABSENT_ACCOUNT);
    expect(typeof result.retrievedAtLedger).toBe("number");
    expect(result.retrievedAtLedger).toBeGreaterThan(0);

    if (result.status === AccountStatus.NOT_FOUND) {
      expect(accountNotFound(result)).toBe(true);
      console.log(
        `[Integration] Absent account reported NOT_FOUND at ledger ${result.retrievedAtLedger}`
      );
    } else {
      expect(accountExists(result)).toBe(true);
      expect(typeof result.sequenceNumber).toBe("string");
      expect(result.nativeBalance.stroops).toMatch(/^[0-9]+$/);
      expect(result.nativeBalance.xlm).toMatch(/^[0-9]+\.[0-9]+$/);
      console.log(
        `[Integration] Absent-account fixture unexpectedly exists; validated EXISTS shape (ledger ${result.retrievedAtLedger})`
      );
    }
  });

  const existingAccountIt = TEST_ACCOUNT ? it : it.skip;

  existingAccountIt(
    "inspects a configured existing account and retrieves native XLM balance (skipped when STELLAR_TEST_ACCOUNT is not set)",
    async () => {
    // STELLAR_TEST_ACCOUNT is operator-provided; this test is skipped when absent.
    const accountId = TEST_ACCOUNT as string;
    const result = await inspector.getAccount(accountId);

    expect(result.status).toBe(AccountStatus.EXISTS);
    expect(accountExists(result)).toBe(true);
    expect(result.publicKey).toBe(accountId);
    expect(typeof result.retrievedAtLedger).toBe("number");
    expect(result.retrievedAtLedger).toBeGreaterThan(0);

    if (result.status === AccountStatus.EXISTS) {
      expect(result.sequenceNumber).toMatch(/^[0-9]+$/);
      expect(result.nativeBalance.stroops).toMatch(/^[0-9]+$/);
      // XLM string uses decimal form (e.g. "1.0", "123.4567890")
      expect(result.nativeBalance.xlm).toMatch(/^[0-9]+\.[0-9]+$/);
      expect(result.nativeBalance.ledger).toBe(result.retrievedAtLedger);

      const balance = await inspector.getNativeBalance(accountId);
      expect(balance).toBe(result.nativeBalance.xlm);

      console.log(
        `[Integration] Account exists: seq=${result.sequenceNumber}, ` +
          `balance=${result.nativeBalance.xlm} XLM (${result.nativeBalance.stroops} stroops), ` +
          `ledger=${result.retrievedAtLedger}`
      );
    }
  });
});
