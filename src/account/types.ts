/**
 * Account Inspection Contract
 *
 * This module defines Stellar QA Lab's internal contract for representing
 * account inspection results. It provides a stable, library-owned abstraction
 * over the official Stellar SDK response model.
 *
 * @packageDocumentation
 */

/**
 * Represents the existence status of an account.
 *
 * @public
 */
export enum AccountStatus {
  /** The account exists on the ledger. */
  EXISTS = "EXISTS",

  /** The account does not exist on the ledger. */
  NOT_FOUND = "NOT_FOUND",
}

/**
 * Represents the native XLM balance of an account.
 *
 * The balance is represented as a string to preserve decimal precision.
 * 1 XLM = 10,000,000 stroops (7 decimal places).
 *
 * @public
 */
export interface NativeBalance {
  /** The native XLM balance in stroops (smallest unit), as a string. */
  readonly stroops: string;

  /** The native XLM balance in XLM, as a string with up to 7 decimal places. */
  readonly xlm: string;

  /**
   * Latest ledger reported by the RPC health endpoint before/during this
   * inspection. Contextual metadata only; not guaranteed to be the exact
   * ledger at which the account entry was read.
   */
  readonly ledger: number;
}

/**
 * Represents the complete result of an account inspection operation.
 *
 * This is a discriminated union keyed by `status`. It preserves relevant
 * account metadata without exposing the entire SDK response object.
 *
 * @public
 */
export type AccountInspectionResult =
  | {
      readonly status: AccountStatus.EXISTS;
      readonly publicKey: string;
      readonly sequenceNumber: string;
      readonly nativeBalance: NativeBalance;
      /**
       * Latest ledger reported by the RPC health endpoint before/during this
       * inspection. Contextual metadata only; not guaranteed to be the exact
       * ledger at which the account entry was read.
       */
      readonly retrievedAtLedger: number;
    }
  | {
      readonly status: AccountStatus.NOT_FOUND;
      readonly publicKey: string;
      /**
       * Latest ledger reported by the RPC health endpoint before/during this
       * inspection. Contextual metadata only; not guaranteed to be the exact
       * ledger at which the account entry was read.
       */
      readonly retrievedAtLedger: number;
    };

/**
 * Type guard to check if an account inspection result represents an existing account.
 *
 * @param result - The account inspection result to check.
 * @returns `true` if the account exists, `false` otherwise.
 * @public
 */
export function accountExists(
  result: AccountInspectionResult
): result is Extract<AccountInspectionResult, { readonly status: AccountStatus.EXISTS }> {
  return result.status === AccountStatus.EXISTS;
}

/**
 * Type guard to check if an account inspection result represents a non-existent account.
 *
 * @param result - The account inspection result to check.
 * @returns `true` if the account was not found, `false` otherwise.
 * @public
 */
export function accountNotFound(
  result: AccountInspectionResult
): result is Extract<AccountInspectionResult, { readonly status: AccountStatus.NOT_FOUND }> {
  return result.status === AccountStatus.NOT_FOUND;
}

/**
 * Configuration options for the AccountInspector.
 *
 * @public
 */
export interface AccountInspectorConfig {
  /**
   * Network passphrase associated with this inspector configuration.
   *
   * Note: native XLM account inspection reads the account ledger entry via
   * `getAccountEntry()` and does not require a passphrase. This field is kept
   * for configuration compatibility and may be used by future account features.
   */
  networkPassphrase?: string;
}
