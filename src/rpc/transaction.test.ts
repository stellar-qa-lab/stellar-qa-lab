/**
 * Tests for the Transaction Response Mapping
 *
 * Verifies that SDK v15.1.0 GetTransactionResponse variants
 * correctly map to Stellar QA Lab's TransactionLookupResult contract.
 */

import { describe, it, expect } from "vitest";
import { Api } from "@stellar/stellar-sdk/rpc";
import { xdr } from "@stellar/stellar-sdk";
import {
  mapTransactionResponse,
  isSuccessfulTx,
  isFailedTx,
  isMissingTx,
} from "./transaction.js";
import {
  TransactionStatus,
  type TransactionLookupResult,
  isSuccessful,
  isFailed,
  isNotFound,
  isTerminal,
  getOutcome,
} from "../transaction/types.js";

// Type aliases for the SDK response variants
type SuccessfulTx = Api.GetSuccessfulTransactionResponse;
type FailedTx = Api.GetFailedTransactionResponse;
type MissingTx = Api.GetMissingTransactionResponse;

// Helper to create a base transaction response
const createBaseResponse = (overrides: Partial<Api.GetAnyTransactionResponse> = {}): Api.GetAnyTransactionResponse => ({
  status: Api.GetTransactionStatus.SUCCESS,
  txHash: "a1b2c3d4e5f6789012345678901234567890abcdef1234567890abcdef123456",
  latestLedger: 1000,
  latestLedgerCloseTime: 1234567890,
  oldestLedger: 500,
  oldestLedgerCloseTime: 1234567000,
  ...overrides,
});

// Minimal XDR-like objects that satisfy the SDK types
// These are test fixtures that match the TypeScript structure
const mockEnvelopeXdr = {} as xdr.TransactionEnvelope;
const mockResultMetaXdr = {} as xdr.TransactionMeta;

// Create a mock TransactionResult that returns a failed code when switch() is called
const createMockFailedResultXdr = (): xdr.TransactionResult => {
  const mockResultResult = {
    switch: () => ({ name: "txFailed" }),
  };
  return {
    result: () => mockResultResult,
  } as unknown as xdr.TransactionResult;
};

// Create a mock TransactionResult that returns a success code when switch() is called
const createMockSuccessResultXdr = (): xdr.TransactionResult => {
  const mockResultResult = {
    switch: () => ({ name: "txSuccess" }),
  };
  return {
    result: () => mockResultResult,
  } as unknown as xdr.TransactionResult;
};

// Helper to create TransactionEvents
const createEvents = (): Api.TransactionEvents => ({
  transactionEventsXdr: [],
  contractEventsXdr: [],
});

describe("isSuccessfulTx", () => {
  it("returns true for SUCCESS status", () => {
    const response: SuccessfulTx = {
      ...createBaseResponse({ status: Api.GetTransactionStatus.SUCCESS }),
      ledger: 1000,
      createdAt: 1234567890,
      applicationOrder: 1,
      feeBump: false,
      envelopeXdr: mockEnvelopeXdr,
      resultXdr: createMockSuccessResultXdr(),
      resultMetaXdr: mockResultMetaXdr,
      events: createEvents(),
    };

    expect(isSuccessfulTx(response)).toBe(true);
  });

  it("returns false for FAILED status", () => {
    const response: FailedTx = {
      ...createBaseResponse({ status: Api.GetTransactionStatus.FAILED }),
      ledger: 1000,
      createdAt: 1234567890,
      applicationOrder: 1,
      feeBump: false,
      envelopeXdr: mockEnvelopeXdr,
      resultXdr: createMockFailedResultXdr(),
      resultMetaXdr: mockResultMetaXdr,
      events: createEvents(),
    };

    expect(isSuccessfulTx(response)).toBe(false);
  });

  it("returns false for NOT_FOUND status", () => {
    const response: MissingTx = {
      ...createBaseResponse({ status: Api.GetTransactionStatus.NOT_FOUND }),
    };

    expect(isSuccessfulTx(response)).toBe(false);
  });
});

describe("isFailedTx", () => {
  it("returns true for FAILED status", () => {
    const response: FailedTx = {
      ...createBaseResponse({ status: Api.GetTransactionStatus.FAILED }),
      ledger: 1000,
      createdAt: 1234567890,
      applicationOrder: 1,
      feeBump: false,
      envelopeXdr: mockEnvelopeXdr,
      resultXdr: createMockFailedResultXdr(),
      resultMetaXdr: mockResultMetaXdr,
      events: createEvents(),
    };

    expect(isFailedTx(response)).toBe(true);
  });

  it("returns false for SUCCESS status", () => {
    const response: SuccessfulTx = {
      ...createBaseResponse({ status: Api.GetTransactionStatus.SUCCESS }),
      ledger: 1000,
      createdAt: 1234567890,
      applicationOrder: 1,
      feeBump: false,
      envelopeXdr: mockEnvelopeXdr,
      resultXdr: createMockSuccessResultXdr(),
      resultMetaXdr: mockResultMetaXdr,
      events: createEvents(),
    };

    expect(isFailedTx(response)).toBe(false);
  });

  it("returns false for NOT_FOUND status", () => {
    const response: MissingTx = {
      ...createBaseResponse({ status: Api.GetTransactionStatus.NOT_FOUND }),
    };

    expect(isFailedTx(response)).toBe(false);
  });
});

describe("isMissingTx", () => {
  it("returns true for NOT_FOUND status", () => {
    const response: MissingTx = {
      ...createBaseResponse({ status: Api.GetTransactionStatus.NOT_FOUND }),
    };

    expect(isMissingTx(response)).toBe(true);
  });

  it("returns false for SUCCESS status", () => {
    const response: SuccessfulTx = {
      ...createBaseResponse({ status: Api.GetTransactionStatus.SUCCESS }),
      ledger: 1000,
      createdAt: 1234567890,
      applicationOrder: 1,
      feeBump: false,
      envelopeXdr: mockEnvelopeXdr,
      resultXdr: createMockSuccessResultXdr(),
      resultMetaXdr: mockResultMetaXdr,
      events: createEvents(),
    };

    expect(isMissingTx(response)).toBe(false);
  });

  it("returns false for FAILED status", () => {
    const response: FailedTx = {
      ...createBaseResponse({ status: Api.GetTransactionStatus.FAILED }),
      ledger: 1000,
      createdAt: 1234567890,
      applicationOrder: 1,
      feeBump: false,
      envelopeXdr: mockEnvelopeXdr,
      resultXdr: createMockFailedResultXdr(),
      resultMetaXdr: mockResultMetaXdr,
      events: createEvents(),
    };

    expect(isMissingTx(response)).toBe(false);
  });
});

describe("mapTransactionResponse", () => {
  const baseSuccessfulResponse: SuccessfulTx = {
    ...createBaseResponse({ status: Api.GetTransactionStatus.SUCCESS }),
    ledger: 1000,
    createdAt: 1234567890,
    applicationOrder: 1,
    feeBump: false,
    envelopeXdr: mockEnvelopeXdr,
    resultXdr: createMockSuccessResultXdr(),
    resultMetaXdr: mockResultMetaXdr,
    events: createEvents(),
  };

  const baseFailedResponse: FailedTx = {
    ...createBaseResponse({ status: Api.GetTransactionStatus.FAILED }),
    ledger: 1000,
    createdAt: 1234567890,
    applicationOrder: 1,
    feeBump: false,
    envelopeXdr: mockEnvelopeXdr,
    resultXdr: createMockFailedResultXdr(),
    resultMetaXdr: mockResultMetaXdr,
    events: createEvents(),
  };

  const baseMissingResponse: MissingTx = {
    ...createBaseResponse({ status: Api.GetTransactionStatus.NOT_FOUND }),
  };

  describe("SUCCESS mapping", () => {
    it("maps successful response to TransactionLookupResult with SUCCESS status", () => {
      const response = { ...baseSuccessfulResponse };
      const result = mapTransactionResponse(response);

      expect(result.status).toBe(TransactionStatus.SUCCESS);
      expect(isSuccessful(result)).toBe(true);
    });

    it("preserves txHash", () => {
      const response = { ...baseSuccessfulResponse };
      const result = mapTransactionResponse(response);

      expect(result.txHash).toBe(response.txHash);
    });

    it("preserves ledger, createdAt, applicationOrder", () => {
      const response = { ...baseSuccessfulResponse };
      const result = mapTransactionResponse(response);

      expect(result.ledger).toBe(response.ledger);
      expect(result.createdAt).toBe(response.createdAt);
      expect(result.applicationOrder).toBe(response.applicationOrder);
    });

    it("includes returnValue when present", () => {
      const returnValue = xdr.ScVal.scvU32(42);
      const response = { ...baseSuccessfulResponse, returnValue };
      const result = mapTransactionResponse(response);

      expect(result.returnValue).toBe(returnValue);
    });

    it("omits returnValue when not present", () => {
      const response = { ...baseSuccessfulResponse };
      // Ensure returnValue is undefined
      delete (response as any).returnValue;
      const result = mapTransactionResponse(response);

      expect(result.returnValue).toBeUndefined();
    });

    it("includes events", () => {
      const response = { ...baseSuccessfulResponse };
      const result = mapTransactionResponse(response);

      expect(result.events).toBe(response.events);
    });
  });

  describe("FAILED mapping", () => {
    it("maps failed response to TransactionLookupResult with FAILED status", () => {
      const response = { ...baseFailedResponse };
      const result = mapTransactionResponse(response);

      expect(result.status).toBe(TransactionStatus.FAILED);
      expect(isFailed(result)).toBe(true);
    });

    it("preserves txHash", () => {
      const response = { ...baseFailedResponse };
      const result = mapTransactionResponse(response);

      expect(result.txHash).toBe(response.txHash);
    });

    it("preserves ledger, createdAt, applicationOrder", () => {
      const response = { ...baseFailedResponse };
      const result = mapTransactionResponse(response);

      expect(result.ledger).toBe(response.ledger);
      expect(result.createdAt).toBe(response.createdAt);
      expect(result.applicationOrder).toBe(response.applicationOrder);
    });

    it("includes a failureReason string", () => {
      const response = { ...baseFailedResponse };
      const result = mapTransactionResponse(response);

      expect(typeof result.failureReason).toBe("string");
      expect(result.failureReason.length).toBeGreaterThan(0);
      expect(result.failureReason).toContain("txFailed");
    });

    it("includes events", () => {
      const response = { ...baseFailedResponse };
      const result = mapTransactionResponse(response);

      expect(result.events).toBe(response.events);
    });
  });

  describe("NOT_FOUND mapping", () => {
    it("maps missing response to TransactionLookupResult with NOT_FOUND status", () => {
      const response = { ...baseMissingResponse };
      const result = mapTransactionResponse(response);

      expect(result.status).toBe(TransactionStatus.NOT_FOUND);
      expect(isNotFound(result)).toBe(true);
    });

    it("preserves txHash", () => {
      const response = { ...baseMissingResponse };
      const result = mapTransactionResponse(response);

      expect(result.txHash).toBe(response.txHash);
    });

    it("preserves latestLedger, oldestLedger, oldestLedgerCloseTime", () => {
      const response = { ...baseMissingResponse };
      const result = mapTransactionResponse(response);

      expect(result.latestLedger).toBe(response.latestLedger);
      expect(result.oldestLedger).toBe(response.oldestLedger);
      expect(result.oldestLedgerCloseTime).toBe(response.oldestLedgerCloseTime);
    });

    it("does not include ledger, createdAt, applicationOrder", () => {
      const response = { ...baseMissingResponse };
      const result = mapTransactionResponse(response);

      expect("ledger" in result).toBe(false);
      expect("createdAt" in result).toBe(false);
      expect("applicationOrder" in result).toBe(false);
    });
  });

  describe("Type correctness", () => {
    it("returns correctly typed result for SUCCESS", () => {
      const response = { ...baseSuccessfulResponse };
      const result = mapTransactionResponse(response);

      // TypeScript should narrow this correctly
      if (isSuccessful(result)) {
        expect(result.status).toBe(TransactionStatus.SUCCESS);
        expect(result.txHash).toBeDefined();
        expect(result.ledger).toBeDefined();
      }
    });

    it("returns correctly typed result for FAILED", () => {
      const response = { ...baseFailedResponse };
      const result = mapTransactionResponse(response);

      if (isFailed(result)) {
        expect(result.status).toBe(TransactionStatus.FAILED);
        expect(result.failureReason).toBeDefined();
      }
    });

    it("returns correctly typed result for NOT_FOUND", () => {
      const response = { ...baseMissingResponse };
      const result = mapTransactionResponse(response);

      if (isNotFound(result)) {
        expect(result.status).toBe(TransactionStatus.NOT_FOUND);
        expect(result.oldestLedger).toBeDefined();
      }
    });

    it("isTerminal works on mapped results", () => {
      const successResult = mapTransactionResponse({ ...baseSuccessfulResponse });
      const failedResult = mapTransactionResponse({ ...baseFailedResponse });
      const notFoundResult = mapTransactionResponse({ ...baseMissingResponse });

      expect(isTerminal(successResult)).toBe(true);
      expect(isTerminal(failedResult)).toBe(true);
      expect(isTerminal(notFoundResult)).toBe(false);
    });

    it("getOutcome works on mapped terminal results", () => {
      const successResult = mapTransactionResponse({ ...baseSuccessfulResponse });
      const failedResult = mapTransactionResponse({ ...baseFailedResponse });

      const successOutcome = getOutcome(successResult);
      expect(successOutcome.status).toBe(TransactionStatus.SUCCESS);

      const failedOutcome = getOutcome(failedResult);
      expect(failedOutcome.status).toBe(TransactionStatus.FAILED);
      expect(typeof failedOutcome.failureReason).toBe("string");
    });
  });

  describe("Error handling", () => {
    it("throws TypeError for unknown status (exhaustiveness check)", () => {
      // Create a response with an unknown status (should not happen with current SDK)
      const unknownResponse = {
        ...createBaseResponse(),
        status: "UNKNOWN_STATUS" as any,
      } as Api.GetTransactionResponse;

      expect(() => mapTransactionResponse(unknownResponse)).toThrow(TypeError);
      expect(() => mapTransactionResponse(unknownResponse)).toThrow("Unknown transaction status");
    });
  });
});