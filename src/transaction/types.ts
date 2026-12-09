/**
 * Transaction Lookup Contract
 *
 * This module defines Stellar QA Lab's internal contract for representing
 * transaction lookup results. It provides a stable, library-owned abstraction
 * over the official Stellar SDK response model.
 *
 * @packageDocumentation
 */

/**
 * Represents the high-level status of a transaction lookup.
 *
 * This is distinct from the SDK's `GetTransactionStatus` enum. The library
 * contract adds `PENDING` to represent transactions that are known to exist
 * but have not yet reached a terminal state (SUCCESS or FAILED).
 *
 * @public
 */
export enum TransactionStatus {
  /** The transaction is known to exist but has not yet reached a terminal state. */
  PENDING = "PENDING",

  /** The transaction was successfully included in a ledger and executed. */
  SUCCESS = "SUCCESS",

  /** The transaction was included in a ledger but failed during execution. */
  FAILED = "FAILED",

  /**
   * The transaction was not found in the RPC's retention window.
   *
   * This does NOT mean the transaction failed. It may mean:
   * - The transaction has not yet been submitted or included
   * - The transaction has expired (exceeded maxTime) and can never succeed
   * - The transaction fell outside the RPC's ledger retention window (~7 days)
   *
   * Callers should check the RPC's `oldestLedger` via `getHealth()` to
   * distinguish between "not yet included" and "permanently unavailable".
   */
  NOT_FOUND = "NOT_FOUND",
}

/**
 * Represents the outcome of a transaction that has reached a terminal state.
 *
 * Only applicable when `TransactionStatus` is `SUCCESS` or `FAILED`.
 * Not applicable for `PENDING` or `NOT_FOUND` statuses.
 *
 * @public
 */
export type TransactionOutcome =
  | { readonly status: TransactionStatus.SUCCESS; readonly returnValue?: unknown }
  | { readonly status: TransactionStatus.FAILED; readonly failureReason: string };

/**
 * Represents the complete result of a transaction lookup operation.
 *
 * This is a discriminated union keyed by `status`. It preserves relevant
 * transaction metadata without exposing the entire SDK response object.
 *
 * @public
 */
export type TransactionLookupResult =
  | { readonly status: TransactionStatus.PENDING; readonly txHash: string; readonly latestLedger: number }
  | { readonly status: TransactionStatus.SUCCESS; readonly txHash: string; readonly ledger: number; readonly createdAt: number; readonly applicationOrder: number; readonly returnValue?: unknown; readonly events?: unknown }
  | { readonly status: TransactionStatus.FAILED; readonly txHash: string; readonly ledger: number; readonly createdAt: number; readonly applicationOrder: number; readonly failureReason: string; readonly events?: unknown }
  | { readonly status: TransactionStatus.NOT_FOUND; readonly txHash: string; readonly latestLedger: number; readonly oldestLedger: number; readonly oldestLedgerCloseTime: number };

/**
 * Type guard to check if a lookup result represents a pending transaction.
 *
 * @param result - The transaction lookup result to check.
 * @returns `true` if the transaction is pending, `false` otherwise.
 * @public
 */
export function isPending(result: TransactionLookupResult): result is Extract<TransactionLookupResult, { readonly status: TransactionStatus.PENDING }> {
  return result.status === TransactionStatus.PENDING;
}

/**
 * Type guard to check if a lookup result represents a successful transaction.
 *
 * @param result - The transaction lookup result to check.
 * @returns `true` if the transaction succeeded, `false` otherwise.
 * @public
 */
export function isSuccessful(result: TransactionLookupResult): result is Extract<TransactionLookupResult, { readonly status: TransactionStatus.SUCCESS }> {
  return result.status === TransactionStatus.SUCCESS;
}

/**
 * Type guard to check if a lookup result represents a failed transaction.
 *
 * @param result - The transaction lookup result to check.
 * @returns `true` if the transaction failed, `false` otherwise.
 * @public
 */
export function isFailed(result: TransactionLookupResult): result is Extract<TransactionLookupResult, { readonly status: TransactionStatus.FAILED }> {
  return result.status === TransactionStatus.FAILED;
}

/**
 * Type guard to check if a lookup result represents a not-found transaction.
 *
 * @param result - The transaction lookup result to check.
 * @returns `true` if the transaction was not found, `false` otherwise.
 * @public
 */
export function isNotFound(result: TransactionLookupResult): result is Extract<TransactionLookupResult, { readonly status: TransactionStatus.NOT_FOUND }> {
  return result.status === TransactionStatus.NOT_FOUND;
}

/**
 * Type guard to check if a lookup result represents a terminal state (success or failure).
 *
 * @param result - The transaction lookup result to check.
 * @returns `true` if the transaction has reached a terminal state, `false` otherwise.
 * @public
 */
export function isTerminal(result: TransactionLookupResult): result is Extract<TransactionLookupResult, { readonly status: TransactionStatus.SUCCESS | TransactionStatus.FAILED }> {
  return result.status === TransactionStatus.SUCCESS || result.status === TransactionStatus.FAILED;
}

/**
 * Extracts the transaction outcome from a terminal lookup result.
 *
 * @param result - A transaction lookup result in a terminal state (SUCCESS or FAILED).
 * @returns The transaction outcome with status and relevant details.
 * @throws {TypeError} If the result is not in a terminal state.
 * @public
 */
export function getOutcome(result: TransactionLookupResult): TransactionOutcome {
  if (result.status === TransactionStatus.SUCCESS) {
    return { status: TransactionStatus.SUCCESS, returnValue: result.returnValue };
  }
  if (result.status === TransactionStatus.FAILED) {
    return { status: TransactionStatus.FAILED, failureReason: result.failureReason };
  }
  throw new TypeError(`Cannot extract outcome from non-terminal status: ${result.status}`);
}