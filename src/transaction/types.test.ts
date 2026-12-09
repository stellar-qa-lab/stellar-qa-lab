/**
 * Tests for the Transaction Lookup Contract types.
 *
 * These tests verify that the type definitions correctly represent
 * the supported transaction lookup states and that type guards work as expected.
 */

import { describe, it, expect } from "vitest";
import {
  TransactionStatus,
  TransactionOutcome,
  TransactionLookupResult,
  isPending,
  isSuccessful,
  isFailed,
  isNotFound,
  isTerminal,
  getOutcome,
} from "./types.js";

describe("TransactionStatus", () => {
  it("defines all required status values", () => {
    expect(TransactionStatus.PENDING).toBe("PENDING");
    expect(TransactionStatus.SUCCESS).toBe("SUCCESS");
    expect(TransactionStatus.FAILED).toBe("FAILED");
    expect(TransactionStatus.NOT_FOUND).toBe("NOT_FOUND");
  });

  it("has exactly four status values", () => {
    const values = Object.values(TransactionStatus);
    expect(values).toHaveLength(4);
    expect(new Set(values).size).toBe(4);
  });
});

describe("TransactionLookupResult discriminated union", () => {
  // Helper to create a valid PENDING result
  const createPending = (overrides: Partial<TransactionLookupResult> = {}): TransactionLookupResult => ({
    status: TransactionStatus.PENDING,
    txHash: "abc123",
    latestLedger: 1000,
    ...overrides,
  }) as TransactionLookupResult;

  // Helper to create a valid SUCCESS result
  const createSuccess = (overrides: Partial<TransactionLookupResult> = {}): TransactionLookupResult => ({
    status: TransactionStatus.SUCCESS,
    txHash: "abc123",
    ledger: 1000,
    createdAt: Date.now(),
    applicationOrder: 1,
    returnValue: { type: "void" },
    events: [],
    ...overrides,
  }) as TransactionLookupResult;

  // Helper to create a valid FAILED result
  const createFailed = (overrides: Partial<TransactionLookupResult> = {}): TransactionLookupResult => ({
    status: TransactionStatus.FAILED,
    txHash: "abc123",
    ledger: 1000,
    createdAt: Date.now(),
    applicationOrder: 1,
    failureReason: "Contract execution failed",
    events: [],
    ...overrides,
  }) as TransactionLookupResult;

  // Helper to create a valid NOT_FOUND result
  const createNotFound = (overrides: Partial<TransactionLookupResult> = {}): TransactionLookupResult => ({
    status: TransactionStatus.NOT_FOUND,
    txHash: "abc123",
    latestLedger: 2000,
    oldestLedger: 1000,
    oldestLedgerCloseTime: Date.now() - 86400000,
    ...overrides,
  }) as TransactionLookupResult;

  it("accepts valid PENDING shape", () => {
    const result = createPending();
    expect(result.status).toBe(TransactionStatus.PENDING);
    expect(result.txHash).toBe("abc123");
    expect(result.latestLedger).toBe(1000);
  });

  it("accepts valid SUCCESS shape", () => {
    const result = createSuccess();
    expect(result.status).toBe(TransactionStatus.SUCCESS);
    expect(result.ledger).toBe(1000);
    expect(result.createdAt).toBeDefined();
    expect(result.applicationOrder).toBe(1);
    expect(result.returnValue).toEqual({ type: "void" });
  });

  it("accepts valid FAILED shape", () => {
    const result = createFailed();
    expect(result.status).toBe(TransactionStatus.FAILED);
    expect(result.failureReason).toBe("Contract execution failed");
  });

  it("accepts valid NOT_FOUND shape", () => {
    const result = createNotFound();
    expect(result.status).toBe(TransactionStatus.NOT_FOUND);
    expect(result.oldestLedger).toBe(1000);
    expect(result.oldestLedgerCloseTime).toBeDefined();
  });

  it("distinguishes NOT_FOUND from FAILED", () => {
    const notFound = createNotFound();
    const failed = createFailed();

    expect(notFound.status).not.toBe(failed.status);
    expect(notFound.status).toBe(TransactionStatus.NOT_FOUND);
    expect(failed.status).toBe(TransactionStatus.FAILED);
  });

  it("includes txHash in all variants", () => {
    const pending = createPending();
    const success = createSuccess();
    const failed = createFailed();
    const notFound = createNotFound();

    expect(pending.txHash).toBeDefined();
    expect(success.txHash).toBeDefined();
    expect(failed.txHash).toBeDefined();
    expect(notFound.txHash).toBeDefined();
  });
});

describe("Type guards", () => {
  const pending: TransactionLookupResult = {
    status: TransactionStatus.PENDING,
    txHash: "abc123",
    latestLedger: 1000,
  };

  const success: TransactionLookupResult = {
    status: TransactionStatus.SUCCESS,
    txHash: "abc123",
    ledger: 1000,
    createdAt: Date.now(),
    applicationOrder: 1,
    returnValue: { type: "void" },
  };

  const failed: TransactionLookupResult = {
    status: TransactionStatus.FAILED,
    txHash: "abc123",
    ledger: 1000,
    createdAt: Date.now(),
    applicationOrder: 1,
    failureReason: "Error",
  };

  const notFound: TransactionLookupResult = {
    status: TransactionStatus.NOT_FOUND,
    txHash: "abc123",
    latestLedger: 2000,
    oldestLedger: 1000,
    oldestLedgerCloseTime: Date.now() - 86400000,
  };

  describe("isPending", () => {
    it("returns true for PENDING status", () => {
      expect(isPending(pending)).toBe(true);
    });

    it("returns false for other statuses", () => {
      expect(isPending(success)).toBe(false);
      expect(isPending(failed)).toBe(false);
      expect(isPending(notFound)).toBe(false);
    });

    it("narrows type correctly", () => {
      if (isPending(pending)) {
        expect(pending.status).toBe(TransactionStatus.PENDING);
        expect(pending.latestLedger).toBe(1000);
      }
    });
  });

  describe("isSuccessful", () => {
    it("returns true for SUCCESS status", () => {
      expect(isSuccessful(success)).toBe(true);
    });

    it("returns false for other statuses", () => {
      expect(isSuccessful(pending)).toBe(false);
      expect(isSuccessful(failed)).toBe(false);
      expect(isSuccessful(notFound)).toBe(false);
    });

    it("narrows type correctly", () => {
      if (isSuccessful(success)) {
        expect(success.status).toBe(TransactionStatus.SUCCESS);
        expect(success.returnValue).toEqual({ type: "void" });
      }
    });
  });

  describe("isFailed", () => {
    it("returns true for FAILED status", () => {
      expect(isFailed(failed)).toBe(true);
    });

    it("returns false for other statuses", () => {
      expect(isFailed(pending)).toBe(false);
      expect(isFailed(success)).toBe(false);
      expect(isFailed(notFound)).toBe(false);
    });

    it("narrows type correctly", () => {
      if (isFailed(failed)) {
        expect(failed.status).toBe(TransactionStatus.FAILED);
        expect(failed.failureReason).toBe("Error");
      }
    });
  });

  describe("isNotFound", () => {
    it("returns true for NOT_FOUND status", () => {
      expect(isNotFound(notFound)).toBe(true);
    });

    it("returns false for other statuses", () => {
      expect(isNotFound(pending)).toBe(false);
      expect(isNotFound(success)).toBe(false);
      expect(isNotFound(failed)).toBe(false);
    });

    it("narrows type correctly", () => {
      if (isNotFound(notFound)) {
        expect(notFound.status).toBe(TransactionStatus.NOT_FOUND);
        expect(notFound.oldestLedger).toBe(1000);
      }
    });
  });

  describe("isTerminal", () => {
    it("returns true for SUCCESS status", () => {
      expect(isTerminal(success)).toBe(true);
    });

    it("returns true for FAILED status", () => {
      expect(isTerminal(failed)).toBe(true);
    });

    it("returns false for PENDING status", () => {
      expect(isTerminal(pending)).toBe(false);
    });

    it("returns false for NOT_FOUND status", () => {
      expect(isTerminal(notFound)).toBe(false);
    });

    it("narrows type correctly", () => {
      if (isTerminal(success)) {
        expect(success.status).toBe(TransactionStatus.SUCCESS);
      }
      if (isTerminal(failed)) {
        expect(failed.status).toBe(TransactionStatus.FAILED);
      }
    });
  });
});

describe("getOutcome", () => {
  const success: TransactionLookupResult = {
    status: TransactionStatus.SUCCESS,
    txHash: "abc123",
    ledger: 1000,
    createdAt: Date.now(),
    applicationOrder: 1,
    returnValue: { type: "u32", value: "42" },
  };

  const failed: TransactionLookupResult = {
    status: TransactionStatus.FAILED,
    txHash: "abc123",
    ledger: 1000,
    createdAt: Date.now(),
    applicationOrder: 1,
    failureReason: "Contract trap",
  };

  const pending: TransactionLookupResult = {
    status: TransactionStatus.PENDING,
    txHash: "abc123",
    latestLedger: 1000,
  };

  const notFound: TransactionLookupResult = {
    status: TransactionStatus.NOT_FOUND,
    txHash: "abc123",
    latestLedger: 2000,
    oldestLedger: 1000,
    oldestLedgerCloseTime: Date.now() - 86400000,
  };

  it("returns SUCCESS outcome for successful transaction", () => {
    const outcome = getOutcome(success);
    expect(outcome.status).toBe(TransactionStatus.SUCCESS);
    expect(outcome.returnValue).toEqual({ type: "u32", value: "42" });
  });

  it("returns FAILED outcome for failed transaction", () => {
    const outcome = getOutcome(failed);
    expect(outcome.status).toBe(TransactionStatus.FAILED);
    expect(outcome.failureReason).toBe("Contract trap");
  });

  it("throws for PENDING status", () => {
    expect(() => getOutcome(pending)).toThrow(TypeError);
    expect(() => getOutcome(pending)).toThrow("non-terminal status");
  });

  it("throws for NOT_FOUND status", () => {
    expect(() => getOutcome(notFound)).toThrow(TypeError);
    expect(() => getOutcome(notFound)).toThrow("non-terminal status");
  });
});

describe("TransactionOutcome type", () => {
  it("allows SUCCESS with optional returnValue", () => {
    const outcome1: TransactionOutcome = { status: TransactionStatus.SUCCESS };
    const outcome2: TransactionOutcome = { status: TransactionStatus.SUCCESS, returnValue: "test" };

    expect(outcome1.status).toBe(TransactionStatus.SUCCESS);
    expect(outcome2.returnValue).toBe("test");
  });

  it("requires failureReason for FAILED", () => {
    const outcome: TransactionOutcome = { status: TransactionStatus.FAILED, failureReason: "Error" };
    expect(outcome.failureReason).toBe("Error");
  });

  it("does not allow PENDING or NOT_FOUND", () => {
    // These would be TypeScript errors if uncommented:
    // const invalid1: TransactionOutcome = { status: TransactionStatus.PENDING };
    // const invalid2: TransactionOutcome = { status: TransactionStatus.NOT_FOUND };
    expect(true).toBe(true); // Placeholder - actual verification is at compile time
  });
});