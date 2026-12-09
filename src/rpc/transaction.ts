/**
 * Transaction Response Mapping
 *
 * Converts Stellar SDK v15.1.0 GetTransactionResponse variants
 * into Stellar QA Lab's public TransactionLookupResult contract.
 *
 * @packageDocumentation
 */

import { Api } from "@stellar/stellar-sdk/rpc";
import {
  TransactionStatus,
  type TransactionLookupResult,
} from "../transaction/types.js";

export type { TransactionLookupResult };

/**
 * Extracts a human-readable failure reason from a failed transaction response.
 *
 * The SDK provides the failure information in `resultXdr` (TransactionResult XDR)
 * and optionally `diagnosticEventsXdr`. This function attempts to extract a
 * meaningful string representation.
 *
 * @param response - The failed transaction response from the SDK.
 * @returns A string describing the failure reason.
 */
function extractFailureReason(response: Api.GetFailedTransactionResponse): string {
  // The resultXdr contains the transaction result which indicates success/failure
  // For a failed transaction, we can inspect the result code via the switch() method
  try {
    const result = response.resultXdr;
    // result() returns TransactionResultResult which has switch() returning TransactionResultCode
    const resultResult = result.result();
    const resultCode = resultResult.switch();
    // TransactionResultCode has a `name` property with the enum variant name
    return `Transaction failed: ${resultCode.name}`;
  } catch {
    // Fallback if XDR parsing fails
    return "Transaction failed (details unavailable)";
  }
}

/**
 * Maps an SDK GetTransactionResponse to the library's TransactionLookupResult.
 *
 * This function handles all three SDK response variants:
 * - GetSuccessfulTransactionResponse (status: "SUCCESS")
 * - GetFailedTransactionResponse (status: "FAILED")
 * - GetMissingTransactionResponse (status: "NOT_FOUND")
 *
 * @param sdkResponse - The transaction response from the Stellar SDK.
 * @returns The mapped TransactionLookupResult.
 * @throws {TypeError} If the response status is unrecognized.
 */
export function mapTransactionResponse(
  sdkResponse: Api.GetTransactionResponse
): TransactionLookupResult {
  const { status, txHash, latestLedger, oldestLedger, oldestLedgerCloseTime } =
    sdkResponse;

  switch (status) {
    case Api.GetTransactionStatus.SUCCESS: {
      const successResponse = sdkResponse as Api.GetSuccessfulTransactionResponse;
      return {
        status: TransactionStatus.SUCCESS,
        txHash,
        ledger: successResponse.ledger,
        createdAt: successResponse.createdAt,
        applicationOrder: successResponse.applicationOrder,
        returnValue: successResponse.returnValue ?? undefined,
        events: successResponse.events,
      };
    }

    case Api.GetTransactionStatus.FAILED: {
      const failedResponse = sdkResponse as Api.GetFailedTransactionResponse;
      return {
        status: TransactionStatus.FAILED,
        txHash,
        ledger: failedResponse.ledger,
        createdAt: failedResponse.createdAt,
        applicationOrder: failedResponse.applicationOrder,
        failureReason: extractFailureReason(failedResponse),
        events: failedResponse.events,
      };
    }

    case Api.GetTransactionStatus.NOT_FOUND: {
      return {
        status: TransactionStatus.NOT_FOUND,
        txHash,
        latestLedger,
        oldestLedger,
        oldestLedgerCloseTime,
      };
    }

    default: {
      // This should never happen with current SDK types, but provides safety
      // if the SDK adds new statuses in the future
      const exhaustiveCheck: never = status;
      throw new TypeError(
        `Unknown transaction status: ${String(exhaustiveCheck)}`
      );
    }
  }
}

/**
 * Type guard for successful transaction responses.
 *
 * @param response - The SDK transaction response to check.
 * @returns `true` if the response represents a successful transaction.
 */
export function isSuccessfulTx(
  response: Api.GetTransactionResponse
): response is Api.GetSuccessfulTransactionResponse {
  return response.status === Api.GetTransactionStatus.SUCCESS;
}

/**
 * Type guard for failed transaction responses.
 *
 * @param response - The SDK transaction response to check.
 * @returns `true` if the response represents a failed transaction.
 */
export function isFailedTx(
  response: Api.GetTransactionResponse
): response is Api.GetFailedTransactionResponse {
  return response.status === Api.GetTransactionStatus.FAILED;
}

/**
 * Type guard for missing transaction responses.
 *
 * @param response - The SDK transaction response to check.
 * @returns `true` if the transaction was not found.
 */
export function isMissingTx(
  response: Api.GetTransactionResponse
): response is Api.GetMissingTransactionResponse {
  return response.status === Api.GetTransactionStatus.NOT_FOUND;
}