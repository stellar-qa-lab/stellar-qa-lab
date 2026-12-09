/**
 * Stellar RPC Client Wrapper
 *
 * Provides a typed, testable boundary around the Stellar SDK's RpcServer
 * for transaction lookup and health diagnostics.
 *
 * @packageDocumentation
 */

import { Server, type Server as SdkServer } from "@stellar/stellar-sdk/rpc";
import type { Api } from "@stellar/stellar-sdk/rpc";
import {
  NetworkError,
  NotFoundError,
  BadResponseError,
  BadRequestError,
} from "@stellar/stellar-sdk";
import {
  mapTransactionResponse,
  type TransactionLookupResult,
} from "./transaction.js";

/**
 * Library-owned health information type.
 *
 * Wraps the SDK's GetHealthResponse with a stable, library-owned interface.
 * Additional fields can be added here without breaking consumers.
 *
 * @public
 */
export interface HealthInfo {
  /** RPC server status (always "healthy" if request succeeds) */
  status: "healthy";
  /** The latest ledger sequence known to the RPC server */
  latestLedger: number;
  /** The number of ledgers the RPC server retains in its history window */
  ledgerRetentionWindow: number;
  /** The oldest ledger sequence available in the RPC server's retention window */
  oldestLedger: number;
  /** Optional: derived field indicating if the server appears healthy */
  isHealthy: boolean;
}

/**
 * Configuration options for the RPC client.
 *
 * These map directly to the SDK's Server.Options.
 *
 * @public
 */
export interface RpcClientConfig {
  /** RPC server URL (e.g., "https://soroban-testnet.stellar.org") */
  serverUrl: string;
  /** Allow HTTP connections (default: false). Must be false in production. */
  allowHttp?: boolean;
  /** Request timeout in milliseconds (default: 0 = no timeout) */
  timeout?: number;
  /** Additional headers to include in requests */
  headers?: Record<string, string>;
}

/**
 * Error class for RPC connection and transport failures.
 *
 * Wraps SDK NetworkError and other transport-level errors.
 * Preserves the original error as the cause.
 *
 * @public
 */
export class RpcConnectionError extends Error {
  public override readonly cause: Error;
  public readonly serverUrl: string;

  constructor(message: string, cause: Error, serverUrl: string) {
    super(message, { cause });
    this.name = "RpcConnectionError";
    this.cause = cause;
    this.serverUrl = serverUrl;
  }
}

/**
 * Error class for RPC-level errors (bad requests, bad responses).
 *
 * Wraps SDK BadRequestError and BadResponseError.
 * Preserves the original error as the cause.
 *
 * @public
 */
export class RpcRequestError extends Error {
  public override readonly cause: Error;
  public readonly serverUrl: string;
  public readonly statusCode?: number;

  constructor(message: string, cause: Error, serverUrl: string, statusCode?: number) {
    super(message, { cause });
    this.name = "RpcRequestError";
    this.cause = cause;
    this.serverUrl = serverUrl;
    this.statusCode = statusCode;
  }
}

/**
 * Error class for unexpected or unclassified RPC errors.
 *
 * @public
 */
export class RpcError extends Error {
  public override readonly cause: Error;
  public readonly serverUrl: string;

  constructor(message: string, cause: Error, serverUrl: string) {
    super(message, { cause });
    this.name = "RpcError";
    this.cause = cause;
    this.serverUrl = serverUrl;
  }
}

/**
 * Type guard to check if an error is an SDK NetworkError.
 */
function isNetworkError(error: unknown): error is NetworkError {
  return error instanceof NetworkError;
}

/**
 * Type guard to check if an error is an SDK NotFoundError.
 */
function isNotFoundError(error: unknown): error is NotFoundError {
  return error instanceof NotFoundError;
}

/**
 * Type guard to check if an error is an SDK BadResponseError.
 */
function isBadResponseError(error: unknown): error is BadResponseError {
  return error instanceof BadResponseError;
}

/**
 * Type guard to check if an error is an SDK BadRequestError.
 */
function isBadRequestError(error: unknown): error is BadRequestError {
  return error instanceof BadRequestError;
}

/**
 * Maps an SDK health response to the library's HealthInfo type.
 *
 * @param sdkResponse - The health response from the SDK.
 * @returns The mapped HealthInfo.
 */
function mapHealthResponse(sdkResponse: Api.GetHealthResponse): HealthInfo {
  return {
    status: sdkResponse.status,
    latestLedger: sdkResponse.latestLedger,
    ledgerRetentionWindow: sdkResponse.ledgerRetentionWindow,
    oldestLedger: sdkResponse.oldestLedger,
    isHealthy: sdkResponse.status === "healthy",
  };
}

/**
 * Wraps an RPC operation, translating SDK errors into library-owned error types.
 *
 * @param operation - The async operation to perform.
 * @param serverUrl - The RPC server URL (for error context).
 * @param operationName - Human-readable name of the operation (for error messages).
 * @returns The result of the operation.
 * @throws {RpcConnectionError} For network/transport failures.
 * @throws {RpcRequestError} For bad requests or bad responses.
 * @throws {RpcError} For unexpected errors.
 */
async function withErrorHandling<T>(
  operation: () => Promise<T>,
  serverUrl: string,
  operationName: string
): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    // Check specific error types FIRST (they extend NetworkError)
    if (isBadResponseError(error)) {
      // Invalid response from server
      const statusCode = error.getResponse?.()?.status;
      throw new RpcRequestError(
        `RPC ${operationName} returned invalid response: ${error.message}`,
        error,
        serverUrl,
        statusCode
      );
    }
    if (isBadRequestError(error)) {
      // Bad request (400)
      const statusCode = error.getResponse?.()?.status;
      throw new RpcRequestError(
        `RPC ${operationName} bad request: ${error.message}`,
        error,
        serverUrl,
        statusCode
      );
    }
    if (isNotFoundError(error)) {
      // NotFoundError from SDK - this is a 404 from the RPC server
      throw new RpcRequestError(
        `RPC ${operationName} not found: ${error.message}`,
        error,
        serverUrl,
        404
      );
    }
    if (isNetworkError(error)) {
      // Network/transport errors (connection refused, timeout, DNS, etc.)
      throw new RpcConnectionError(
        `RPC ${operationName} failed: ${error.message}`,
        error,
        serverUrl
      );
    }
    // Unknown error - wrap generically
    const cause = error instanceof Error ? error : new Error(String(error));
    throw new RpcError(
      `RPC ${operationName} failed unexpectedly: ${cause.message}`,
      cause,
      serverUrl
    );
  }
}

/**
 * Stellar RPC Client
 *
 * A typed wrapper around the Stellar SDK's Server that provides
 * transaction lookup and health diagnostics with library-owned types
 * and clear error boundaries.
 *
 * @public
 */
export class RpcClient {
  private readonly server: SdkServer;
  private readonly serverUrl: string;

  /**
   * Creates a new RPC client.
   *
   * @param config - Client configuration including server URL and options.
   * @throws {TypeError} If serverUrl is not a valid HTTP/HTTPS URL.
   */
  constructor(config: RpcClientConfig) {
    const { serverUrl, allowHttp, timeout, headers } = config;

    // Validate server URL
    try {
      new URL(serverUrl);
    } catch {
      throw new TypeError(`Invalid server URL: ${serverUrl}`);
    }

    // Enforce HTTPS for production-like URLs (warn but allow via allowHttp)
    if (!allowHttp && serverUrl.startsWith("http:")) {
      // Allow localhost HTTP for development
      const url = new URL(serverUrl);
      const isLocalhost = url.hostname === "localhost" || url.hostname === "127.0.0.1";
      if (!isLocalhost) {
        throw new TypeError(
          `HTTP connections are not allowed in production. ` +
          `Use HTTPS or set allowHttp: true for local development.`
        );
      }
    }

    this.serverUrl = serverUrl;
    this.server = new Server(serverUrl, {
      allowHttp,
      timeout,
      headers,
    });
  }

  /**
   * Returns the RPC server URL this client is connected to.
   */
  getServerUrl(): string {
    return this.serverUrl;
  }

  /**
   * Fetches a transaction by hash and maps it to the library's result type.
   *
   * @param hash - Hex-encoded transaction hash.
   * @returns The transaction lookup result.
   * @throws {RpcConnectionError} If the RPC server cannot be reached.
   * @throws {RpcRequestError} If the RPC returns an error response.
   * @throws {RpcError} For unexpected errors.
   *
   * Note: A NOT_FOUND transaction status is a valid result, not an error.
   * Check the returned result's status field.
   */
  async getTransaction(hash: string): Promise<TransactionLookupResult> {
    if (typeof hash !== "string" || !hash.trim()) {
      throw new TypeError("Transaction hash must be a non-empty string");
    }

    return withErrorHandling(
      async () => {
        const sdkResponse = await this.server.getTransaction(hash);
        return mapTransactionResponse(sdkResponse);
      },
      this.serverUrl,
      "getTransaction"
    );
  }

  /**
   * Checks the health of the RPC server.
   *
   * @returns Health information including ledger range and status.
   * @throws {RpcConnectionError} If the RPC server cannot be reached.
   * @throws {RpcRequestError} If the RPC returns an error response.
   * @throws {RpcError} For unexpected errors.
   */
  async getHealth(): Promise<HealthInfo> {
    return withErrorHandling(
      async () => {
        const sdkResponse = await this.server.getHealth();
        return mapHealthResponse(sdkResponse);
      },
      this.serverUrl,
      "getHealth"
    );
  }

  /**
   * Returns the underlying SDK server instance for advanced use cases.
   *
   * @internal
   */
  getSdkServer(): SdkServer {
    return this.server;
  }
}

/**
 * Creates a new RPC client with the given configuration.
 *
 * This is a convenience function for functional-style usage.
 *
 * @param config - Client configuration.
 * @returns A new RpcClient instance.
 * @public
 */
export function createRpcClient(config: RpcClientConfig): RpcClient {
  return new RpcClient(config);
}