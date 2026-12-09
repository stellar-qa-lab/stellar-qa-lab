/**
 * Account Inspector
 *
 * Provides read-only inspection of Stellar accounts using Soroban RPC.
 *
 * @packageDocumentation
 */

import { StrKey } from "@stellar/stellar-sdk";
import {
  BadRequestError,
  BadResponseError,
  NetworkError,
  NotFoundError,
} from "@stellar/stellar-sdk";
import {
  RpcClient,
  RpcConnectionError,
  RpcError,
  RpcRequestError,
} from "../rpc/client.js";
import {
  AccountStatus,
  type AccountInspectionResult,
  type AccountInspectorConfig,
} from "./types.js";

/**
 * AccountInspector provides methods to retrieve account information
 * and native XLM balances from a Stellar Soroban RPC server.
 *
 * @public
 */
export class AccountInspector {
  private readonly client: RpcClient;
  private readonly config: { networkPassphrase: string };

  /**
   * Creates a new AccountInspector.
   *
   * @param client - The RPC client to use for account lookups.
   * @param config - Optional account inspector configuration.
   */
  constructor(client: RpcClient, config: AccountInspectorConfig = {}) {
    this.client = client;
    this.config = this.validateConfig(config);
  }

  /**
   * Retrieves account information for a given public key.
   *
   * Uses the SDK's RpcServer.getAccountEntry API to read the account ledger
   * entry (including native XLM balance in stroops). It also reads
   * RpcServer.getHealth() for contextual ledger metadata (`latestLedger`).
   * Calls go through the configured RpcClient's underlying SDK server.
   *
   * `retrievedAtLedger` / `nativeBalance.ledger` reflect the latest ledger
   * reported by the health endpoint before/during inspection; they are not an
   * atomic snapshot guarantee for the account entry read.
   *
   * The health endpoint must report `status: "healthy"` before account lookup proceeds.
   *
   * @param publicKey - Valid Stellar account public key (G...).
   * @returns Account inspection result including status, sequence number, and balance.
   * @throws {TypeError} If the public key is invalid or unsupported.
   * @throws {RpcConnectionError} If the RPC server cannot be reached.
   * @throws {RpcRequestError} If the RPC returns an error response.
   * @throws {RpcError} For unexpected RPC errors.
   */
  async getAccount(publicKey: string): Promise<AccountInspectionResult> {
    const normalizedPublicKey = this.validatePublicKey(publicKey);
    const sdkServer = this.client.getSdkServer();
    const serverUrl = this.client.getServerUrl();

    try {
      // Fetch latest ledger context from the RPC health endpoint. This is
      // contextual metadata (latest ledger reported by the RPC at health-check
      // time), not an atomic snapshot of the account entry read that follows.
      // NOTE: use getHealth() here (not getLatestLedger()) because the installed
      // SDK v15.1.0 getLatestLedger() parser can fail against newer RPC XDR
      // responses; getHealth() provides the latest ledger number reliably.
      const health = await sdkServer.getHealth();
      const status = (health as { status?: unknown } | null | undefined)?.status;
      if (status !== "healthy") {
        throw new RpcError(
          `RPC getAccount cannot proceed: health endpoint reported non-healthy status (${String(status)})`,
          new Error(`Invalid health status: ${String(status)}`),
          serverUrl
        );
      }
      const latestLedger = (health as { latestLedger?: unknown } | null | undefined)?.latestLedger;
      if (typeof latestLedger !== "number" || !Number.isInteger(latestLedger) || latestLedger < 0) {
        throw new RpcError(
          `RPC getAccount returned invalid health metadata: latestLedger must be a non-negative integer`,
          new Error(`Invalid latestLedger: ${String(latestLedger)}`),
          serverUrl
        );
      }

      try {
        const accountEntry = await sdkServer.getAccountEntry(normalizedPublicKey);
        const stroops = accountEntry.balance().toString();
        const xlm = this.stroopsToXlm(stroops);

        return {
          status: AccountStatus.EXISTS,
          publicKey: normalizedPublicKey,
          sequenceNumber: accountEntry.seqNum().toString(),
          nativeBalance: {
            stroops,
            xlm,
            ledger: latestLedger,
          },
          retrievedAtLedger: latestLedger,
        };
      } catch (error) {
        if (this.isAccountNotFoundError(error)) {
          return {
            status: AccountStatus.NOT_FOUND,
            publicKey: normalizedPublicKey,
            retrievedAtLedger: latestLedger,
          };
        }
        throw error;
      }
    } catch (error) {
      throw this.mapError(error, "getAccount", serverUrl);
    }
  }

  /**
   * Retrieves the native XLM balance for a given public key.
   *
   * @param publicKey - Valid Stellar account public key (G...).
   * @returns Native XLM balance as a string, or `null` if the account does not exist.
   * @throws {TypeError} If the public key is invalid or unsupported.
   * @throws {RpcConnectionError} If the RPC server cannot be reached.
   * @throws {RpcRequestError} If the RPC returns an error response.
   * @throws {RpcError} For unexpected RPC errors.
   */
  async getNativeBalance(publicKey: string): Promise<string | null> {
    const result = await this.getAccount(publicKey);
    if (result.status === AccountStatus.NOT_FOUND) {
      return null;
    }
    return result.nativeBalance.xlm;
  }

  /**
   * Returns the RPC client used by this inspector.
   */
  getClient(): RpcClient {
    return this.client;
  }

  /**
   * Validates a Stellar public key.
   *
   * Accepts Ed25519 public keys (G...) as supported by `getAccountEntry()`.
   * Muxed accounts (M...) are explicitly rejected because the installed SDK's
   * `getAccountEntry()`/account lookup path does not accept muxed strkeys and
   * the muxed-id handling would be ambiguous for this account-level API.
   *
   * @returns The normalized (trimmed) public key.
   * @throws {TypeError} If invalid or unsupported.
   */
  private validatePublicKey(publicKey: string): string {
    if (typeof publicKey !== "string" || !publicKey.trim()) {
      throw new TypeError("Public key must be a non-empty string");
    }

    const normalized = publicKey.trim();

    if (StrKey.isValidEd25519PublicKey(normalized)) {
      return normalized;
    }

    if (StrKey.isValidMed25519PublicKey(normalized)) {
      throw new TypeError(
        `Muxed accounts (M...) are not supported by getAccount(): ${normalized}. ` +
          "Provide the underlying Ed25519 account address (G...)."
      );
    }

    throw new TypeError(`Invalid Stellar public key format: ${publicKey}`);
  }

  /**
   * Normalizes configuration with defaults.
   */
  private validateConfig(config: AccountInspectorConfig): { networkPassphrase: string } {
    const DEFAULT_TESTNET = "Test SDF Network ; September 2015";
    const networkPassphrase = config.networkPassphrase ?? DEFAULT_TESTNET;

    if (typeof networkPassphrase !== "string" || !networkPassphrase.trim()) {
      throw new TypeError("networkPassphrase must be a non-empty string");
    }

    return { networkPassphrase };
  }

  /**
   * Converts a stroops amount (string) to XLM string representation.
   * Uses string arithmetic only to preserve precision.
   */
  private stroopsToXlm(stroops: string): string {
    // stroops is a string representation of an integer amount.
    // 1 XLM = 10,000,000 stroops (7 decimal places).
    const isNegative = stroops.startsWith("-");
    const digits = isNegative ? stroops.slice(1) : stroops;

    if (!/^[0-9]+$/.test(digits)) {
      throw new TypeError(`Invalid stroops amount: ${stroops}`);
    }

    const padded = digits.padStart(8, "0");
    const integerPart = padded.slice(0, -7) || "0";
    const decimalPart = padded.slice(-7).replace(/0+$/, "");
    const formatted = decimalPart ? `${integerPart}.${decimalPart}` : `${integerPart}.0`;
    return isNegative ? `-${formatted}` : formatted;
  }

  /**
   * Detects the SDK's account-not-found signal from getAccountEntry().
   *
   * The installed SDK (v15.1.0) throws `Error("Account not found: <address>")`
   * when the ledger entry is missing.
   */
  private isAccountNotFoundError(error: unknown): boolean {
    return (
      error instanceof Error &&
      error.message.startsWith("Account not found:")
    );
  }

  /**
   * Maps SDK/network errors to library error types.
   */
  private mapError(error: unknown, operationName: string, serverUrl: string): Error {
    if (error instanceof RpcConnectionError || error instanceof RpcRequestError || error instanceof RpcError) {
      return error;
    }

    if (error instanceof BadResponseError) {
      const statusCode = (error as BadResponseError & { response?: { status?: number } }).response?.status;
      return new RpcRequestError(
        `RPC ${operationName} returned invalid response: ${error.message}`,
        error,
        serverUrl,
        statusCode
      );
    }

    if (error instanceof BadRequestError) {
      const statusCode = (error as BadRequestError & { response?: { status?: number } }).response?.status;
      return new RpcRequestError(
        `RPC ${operationName} bad request: ${error.message}`,
        error,
        serverUrl,
        statusCode
      );
    }

    if (error instanceof NotFoundError) {
      return new RpcRequestError(
        `RPC ${operationName} not found: ${error.message}`,
        error,
        serverUrl,
        404
      );
    }

    if (error instanceof NetworkError) {
      return new RpcConnectionError(
        `RPC ${operationName} failed: ${error.message}`,
        error,
        serverUrl
      );
    }

    if (error instanceof Error) {
      return new RpcError(
        `RPC ${operationName} failed unexpectedly: ${error.message}`,
        error,
        serverUrl
      );
    }

    return new RpcError(
      `RPC ${operationName} failed unexpectedly: ${String(error)}`,
      new Error(String(error)),
      serverUrl
    );
  }
}

/**
 * Creates a new AccountInspector with a new RpcClient.
 *
 * @param rpcConfig - Configuration for the underlying RPC client.
 * @param inspectorConfig - Optional account inspector configuration.
 * @returns A new AccountInspector instance.
 * @public
 */
export function createAccountInspector(
  rpcConfig: import("../rpc/client.js").RpcClientConfig,
  inspectorConfig: AccountInspectorConfig = {}
): AccountInspector {
  const client = new RpcClient(rpcConfig);
  return new AccountInspector(client, inspectorConfig);
}
