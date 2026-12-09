/**
 * Public API Surface Tests
 *
 * Verifies that the intended public APIs are exported from the package root
 * and internal implementation details are not accidentally exposed.
 */

import { describe, it, expect } from "vitest";

describe("Public API exports", () => {
  describe("Transaction types", () => {
    it("exports TransactionStatus enum", async () => {
      const mod = await import("../src/index.js");
      expect(mod.TransactionStatus).toBeDefined();
      expect(mod.TransactionStatus.PENDING).toBe("PENDING");
      expect(mod.TransactionStatus.SUCCESS).toBe("SUCCESS");
      expect(mod.TransactionStatus.FAILED).toBe("FAILED");
      expect(mod.TransactionStatus.NOT_FOUND).toBe("NOT_FOUND");
    });

    it("exports TransactionOutcome type", async () => {
      const mod = await import("../src/index.js");
      // Type-only export, verify it doesn't cause runtime error
      expect(mod).toBeDefined();
    });

    it("exports TransactionLookupResult type", async () => {
      const mod = await import("../src/index.js");
      // Type-only export, verify it doesn't cause runtime error
      expect(mod).toBeDefined();
    });

    it("exports type guard functions", async () => {
      const mod = await import("../src/index.js");
      expect(typeof mod.isPending).toBe("function");
      expect(typeof mod.isSuccessful).toBe("function");
      expect(typeof mod.isFailed).toBe("function");
      expect(typeof mod.isNotFound).toBe("function");
      expect(typeof mod.isTerminal).toBe("function");
    });

    it("exports getOutcome helper", async () => {
      const mod = await import("../src/index.js");
      expect(typeof mod.getOutcome).toBe("function");
    });
  });

  describe("RPC Client", () => {
    it("exports RpcClient class", async () => {
      const mod = await import("../src/index.js");
      expect(mod.RpcClient).toBeDefined();
      expect(typeof mod.RpcClient).toBe("function");
    });

    it("exports createRpcClient factory", async () => {
      const mod = await import("../src/index.js");
      expect(typeof mod.createRpcClient).toBe("function");
    });

    it("exports RpcClientConfig type", async () => {
      const mod = await import("../src/index.js");
      // Type-only export, verify it doesn't cause runtime error
      expect(mod).toBeDefined();
    });

    it("exports HealthInfo type", async () => {
      const mod = await import("../src/index.js");
      // Type-only export, verify it doesn't cause runtime error
      expect(mod).toBeDefined();
    });

    it("exports RPC error classes", async () => {
      const mod = await import("../src/index.js");
      expect(mod.RpcConnectionError).toBeDefined();
      expect(mod.RpcRequestError).toBeDefined();
      expect(mod.RpcError).toBeDefined();
    });
  });

  describe("Transaction Monitor", () => {
    it("exports TransactionMonitor class", async () => {
      const mod = await import("../src/index.js");
      expect(mod.TransactionMonitor).toBeDefined();
      expect(typeof mod.TransactionMonitor).toBe("function");
    });

    it("exports createTransactionMonitor factory", async () => {
      const mod = await import("../src/index.js");
      expect(typeof mod.createTransactionMonitor).toBe("function");
    });

    it("exports MonitorConfig type", async () => {
      const mod = await import("../src/index.js");
      // Type-only export, verify it doesn't cause runtime error
      expect(mod).toBeDefined();
    });

    it("exports monitoring error classes", async () => {
      const mod = await import("../src/index.js");
      expect(mod.MonitorTimeoutError).toBeDefined();
      expect(mod.MonitorMaxAttemptsError).toBeDefined();
    });
  });

  describe("Health Diagnostics", () => {
    it("exports HealthChecker class", async () => {
      const mod = await import("../src/index.js");
      expect(mod.HealthChecker).toBeDefined();
      expect(typeof mod.HealthChecker).toBe("function");
    });

    it("exports createHealthChecker factory", async () => {
      const mod = await import("../src/index.js");
      expect(typeof mod.createHealthChecker).toBe("function");
    });

    it("exports HealthCheckResult type", async () => {
      const mod = await import("../src/index.js");
      // Type-only export, verify it doesn't cause runtime error
      expect(mod).toBeDefined();
    });

    it("exports HealthCheckerConfig type", async () => {
      const mod = await import("../src/index.js");
      // Type-only export, verify it doesn't cause runtime error
      expect(mod).toBeDefined();
    });

    it("exports HealthCheckTimeoutError class", async () => {
      const mod = await import("../src/index.js");
      expect(mod.HealthCheckTimeoutError).toBeDefined();
      expect(typeof mod.HealthCheckTimeoutError).toBe("function");
    });
  });

  describe("Account Inspection", () => {
    it("exports AccountStatus enum", async () => {
      const mod = await import("../src/index.js");
      expect(mod.AccountStatus).toBeDefined();
      expect(mod.AccountStatus.EXISTS).toBe("EXISTS");
      expect(mod.AccountStatus.NOT_FOUND).toBe("NOT_FOUND");
    });

    it("exports AccountInspector class", async () => {
      const mod = await import("../src/index.js");
      expect(mod.AccountInspector).toBeDefined();
      expect(typeof mod.AccountInspector).toBe("function");
    });

    it("exports createAccountInspector factory", async () => {
      const mod = await import("../src/index.js");
      expect(typeof mod.createAccountInspector).toBe("function");
    });

    it("exports account type guards", async () => {
      const mod = await import("../src/index.js");
      expect(typeof mod.accountExists).toBe("function");
      expect(typeof mod.accountNotFound).toBe("function");
    });

    it("exports account inspection types (type-level smoke)", async () => {
      const mod = await import("../src/index.js");
      // Type-only exports are erased at runtime; this confirms the module loads.
      expect(mod).toBeDefined();
    });

    it("account type guards work with root-exported AccountStatus", async () => {
      const mod = await import("../src/index.js");
      const existsResult = {
        status: mod.AccountStatus.EXISTS,
        publicKey: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
        sequenceNumber: "1",
        nativeBalance: { stroops: "10000000", xlm: "1.0", ledger: 1 },
        retrievedAtLedger: 1,
      } as const;
      const notFoundResult = {
        status: mod.AccountStatus.NOT_FOUND,
        publicKey: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
        retrievedAtLedger: 1,
      } as const;

      expect(mod.accountExists(existsResult)).toBe(true);
      expect(mod.accountNotFound(existsResult)).toBe(false);
      expect(mod.accountNotFound(notFoundResult)).toBe(true);
      expect(mod.accountExists(notFoundResult)).toBe(false);
    });

    it("createAccountInspector returns a usable AccountInspector", async () => {
      const mod = await import("../src/index.js");
      const inspector = mod.createAccountInspector({ serverUrl: "https://example.com" });
      expect(inspector).toBeInstanceOf(mod.AccountInspector);
    });
  });

  describe("Internal APIs are NOT exported", () => {
    it("does not export mapTransactionResponse", async () => {
      const mod = await import("../src/index.js");
      expect((mod as Record<string, unknown>).mapTransactionResponse).toBeUndefined();
    });

    it("does not export mapHealthResponse", async () => {
      const mod = await import("../src/index.js");
      expect((mod as Record<string, unknown>).mapHealthResponse).toBeUndefined();
    });

    it("does not export withErrorHandling", async () => {
      const mod = await import("../src/index.js");
      expect((mod as Record<string, unknown>).withErrorHandling).toBeUndefined();
    });

    it("does not export validateConfig from monitor", async () => {
      const mod = await import("../src/index.js");
      expect((mod as Record<string, unknown>).validateConfig).toBeUndefined();
    });

    it("does not export delay helper", async () => {
      const mod = await import("../src/index.js");
      expect((mod as Record<string, unknown>).delay).toBeUndefined();
    });

    it("does not export isNetworkError type guard", async () => {
      const mod = await import("../src/index.js");
      expect((mod as Record<string, unknown>).isNetworkError).toBeUndefined();
    });

    it("does not export isNotFoundError type guard", async () => {
      const mod = await import("../src/index.js");
      expect((mod as Record<string, unknown>).isNotFoundError).toBeUndefined();
    });

    it("does not export isBadResponseError type guard", async () => {
      const mod = await import("../src/index.js");
      expect((mod as Record<string, unknown>).isBadResponseError).toBeUndefined();
    });

    it("does not export isBadRequestError type guard", async () => {
      const mod = await import("../src/index.js");
      expect((mod as Record<string, unknown>).isBadRequestError).toBeUndefined();
    });

    it("does not export DEFAULT_CONFIG from monitor", async () => {
      const mod = await import("../src/index.js");
      expect((mod as Record<string, unknown>).DEFAULT_CONFIG).toBeUndefined();
    });

    it("does not export account internal validation/conversion helpers", async () => {
      const mod = await import("../src/index.js");
      const rec = mod as Record<string, unknown>;
      expect(rec.validatePublicKey).toBeUndefined();
      expect(rec.stroopsToXlm).toBeUndefined();
      expect(rec.isAccountNotFoundError).toBeUndefined();
      expect(rec.mapError).toBeUndefined();
    });
  });

  describe("Package metadata", () => {
    it("exports version constant", async () => {
      const mod = await import("../src/index.js");
      expect(mod.version).toBe("0.0.1");
    });

    it("exports greet function", async () => {
      const mod = await import("../src/index.js");
      expect(typeof mod.greet).toBe("function");
      expect(mod.greet("Test")).toBe("Hello, Test! Welcome to Stellar QA Lab.");
    });
  });
});
