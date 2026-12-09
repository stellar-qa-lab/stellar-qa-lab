/**
 * Transaction Monitor
 *
 * Polls Stellar RPC for transaction status changes and waits for terminal states.
 *
 * @packageDocumentation
 */

import { RpcClient, RpcConnectionError, RpcRequestError, RpcError, type RpcClientConfig } from "../rpc/client.js";
import { TransactionStatus, isTerminal, isNotFound, type TransactionLookupResult } from "../transaction/types.js";

/**
 * Configuration options for transaction monitoring.
 *
 * @public
 */
export interface MonitorConfig {
  /** Interval between transaction lookups in milliseconds. Default: 1000ms */
  pollIntervalMs?: number;
  /** Maximum time to wait for a terminal state in milliseconds. Default: 60000ms */
  timeoutMs?: number;
  /** Maximum number of lookup attempts. Default: no limit (bounded by timeout) */
  maxAttempts?: number;
}

/**
 * Default monitoring configuration.
 */
const DEFAULT_CONFIG: Required<MonitorConfig> = {
  pollIntervalMs: 1000,
  timeoutMs: 60_000,
  maxAttempts: Number.MAX_SAFE_INTEGER,
};

/**
 * Error thrown when transaction monitoring times out.
 *
 * This is a library-owned error type distinct from transaction outcomes.
 * The transaction itself is not failed — monitoring simply stopped.
 *
 * @public
 */
export class MonitorTimeoutError extends Error {
  public readonly txHash: string;
  public readonly timeoutMs: number;
  public readonly attempts: number;
  public readonly lastResult?: TransactionLookupResult;

  constructor(message: string, options: {
    txHash: string;
    timeoutMs: number;
    attempts: number;
    lastResult?: TransactionLookupResult;
  }) {
    super(message);
    this.name = "MonitorTimeoutError";
    this.txHash = options.txHash;
    this.timeoutMs = options.timeoutMs;
    this.attempts = options.attempts;
    this.lastResult = options.lastResult;
  }
}

/**
 * Error thrown when maximum attempts are reached.
 *
 * @public
 */
export class MonitorMaxAttemptsError extends Error {
  public readonly txHash: string;
  public readonly maxAttempts: number;
  public readonly lastResult?: TransactionLookupResult;

  constructor(message: string, options: {
    txHash: string;
    maxAttempts: number;
    lastResult?: TransactionLookupResult;
  }) {
    super(message);
    this.name = "MonitorMaxAttemptsError";
    this.txHash = options.txHash;
    this.maxAttempts = options.maxAttempts;
    this.lastResult = options.lastResult;
  }
}

/**
 * Validates and normalizes the monitor configuration.
 *
 * @param config - Raw configuration from the user.
 * @returns Validated configuration with defaults applied.
 * @throws {TypeError} If any configuration value is invalid.
 */
function validateConfig(config: MonitorConfig = {}): Required<MonitorConfig> {
  const pollIntervalMs = config.pollIntervalMs ?? DEFAULT_CONFIG.pollIntervalMs;
  const timeoutMs = config.timeoutMs ?? DEFAULT_CONFIG.timeoutMs;
  const maxAttempts = config.maxAttempts ?? DEFAULT_CONFIG.maxAttempts;

  if (!Number.isInteger(pollIntervalMs) || pollIntervalMs <= 0) {
    throw new TypeError("pollIntervalMs must be a positive integer");
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) {
    throw new TypeError("timeoutMs must be a positive integer");
  }
  if (!Number.isInteger(maxAttempts) || maxAttempts <= 0) {
    throw new TypeError("maxAttempts must be a positive integer");
  }
  if (pollIntervalMs > timeoutMs) {
    throw new TypeError("pollIntervalMs cannot exceed timeoutMs");
  }

  return { pollIntervalMs, timeoutMs, maxAttempts };
}

/**
 * Creates a delay promise.
 *
 * @param ms - Milliseconds to delay.
 * @returns Promise that resolves after the specified delay.
 */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * TransactionMonitor polls an RPC server for transaction status changes.
 *
 * It repeatedly calls `RpcClient.getTransaction()` until the transaction
 * reaches a terminal state (SUCCESS or FAILED) or monitoring limits are reached.
 *
 * @public
 */
export class TransactionMonitor {
  private readonly client: RpcClient;
  private readonly config: Required<MonitorConfig>;

  /**
   * Creates a new TransactionMonitor.
   *
   * @param client - The RPC client to use for transaction lookups.
   * @param config - Optional monitoring configuration.
   */
  constructor(client: RpcClient, config: MonitorConfig = {}) {
    this.client = client;
    this.config = validateConfig(config);
  }

  /**
   * Waits for a transaction to reach a terminal state.
   *
   * Polls the RPC server at the configured interval until the transaction
   * is found (SUCCESS or FAILED) or monitoring limits are exceeded.
   *
   * - Returns immediately on SUCCESS or FAILED.
   * - Continues polling on NOT_FOUND.
   * - Does NOT fabricate PENDING from NOT_FOUND.
   * - Propagates RPC errors without retry.
   * - Throws MonitorTimeoutError if timeout is reached.
   * - Throws MonitorMaxAttemptsError if maxAttempts is reached.
   *
   * @param hash - Hex-encoded transaction hash.
   * @returns The transaction lookup result in a terminal state.
   * @throws {MonitorTimeoutError} If the timeout is reached before a terminal state.
   * @throws {MonitorMaxAttemptsError} If maxAttempts is reached before a terminal state.
   * @throws {RpcConnectionError} If the RPC server cannot be reached.
   * @throws {RpcRequestError} If the RPC returns an error response.
   * @throws {RpcError} For unexpected RPC errors.
   * @throws {TypeError} If the hash is invalid.
   */
  async waitForTransaction(hash: string): Promise<TransactionLookupResult> {
    if (typeof hash !== "string" || !hash.trim()) {
      throw new TypeError("Transaction hash must be a non-empty string");
    }

    const { pollIntervalMs, timeoutMs, maxAttempts } = this.config;
    const startTime = Date.now();
    let attempts = 0;
    let lastResult: TransactionLookupResult | undefined;

    while (true) {
      // Check max attempts
      if (attempts >= maxAttempts) {
        throw new MonitorMaxAttemptsError(
          `Monitoring stopped: maximum ${maxAttempts} attempt(s) reached for transaction ${hash}`,
          { txHash: hash, maxAttempts, lastResult }
        );
      }

      // Check timeout
      const elapsed = Date.now() - startTime;
      if (elapsed >= timeoutMs) {
        throw new MonitorTimeoutError(
          `Monitoring timed out after ${timeoutMs}ms waiting for transaction ${hash}`,
          { txHash: hash, timeoutMs, attempts, lastResult }
        );
      }

      attempts++;

      // Fetch transaction status
      const result = await this.client.getTransaction(hash);
      lastResult = result;

      // Terminal state reached — return immediately
      if (isTerminal(result)) {
        return result;
      }

      // NOT_FOUND — continue polling
      if (isNotFound(result)) {
        // Calculate remaining time before next poll
        const remainingTime = timeoutMs - (Date.now() - startTime);

        // If we'd exceed timeout on next poll, stop now
        if (remainingTime <= 0) {
          throw new MonitorTimeoutError(
            `Monitoring timed out after ${timeoutMs}ms waiting for transaction ${hash}`,
            { txHash: hash, timeoutMs, attempts, lastResult }
          );
        }

        // Sleep for the poll interval or remaining time, whichever is shorter
        const sleepMs = Math.min(pollIntervalMs, remainingTime);
        await delay(sleepMs);

        continue;
      }

      // PENDING status (shouldn't come from SDK but handled for completeness)
      // Treat as non-terminal and continue polling
      const remainingTime = timeoutMs - (Date.now() - startTime);
      if (remainingTime <= 0) {
        throw new MonitorTimeoutError(
          `Monitoring timed out after ${timeoutMs}ms waiting for transaction ${hash}`,
          { txHash: hash, timeoutMs, attempts, lastResult }
        );
      }
      const sleepMs = Math.min(pollIntervalMs, remainingTime);
      await delay(sleepMs);
    }
  }

  /**
   * Returns the RPC client used by this monitor.
   */
  getClient(): RpcClient {
    return this.client;
  }

  /**
   * Returns the effective monitoring configuration.
   */
  getConfig(): Required<MonitorConfig> {
    return { ...this.config };
  }
}

/**
 * Creates a new TransactionMonitor with a new RpcClient.
 *
 * Convenience function for one-shot monitoring without reusing a client.
 *
 * @param rpcConfig - Configuration for the underlying RPC client.
 * @param monitorConfig - Optional monitoring configuration.
 * @returns A new TransactionMonitor instance.
 * @public
 */
export function createTransactionMonitor(
  rpcConfig: RpcClientConfig,
  monitorConfig: MonitorConfig = {}
): TransactionMonitor {
  const client = new RpcClient(rpcConfig);
  return new TransactionMonitor(client, monitorConfig);
}