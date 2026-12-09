/**
 * RPC Health Diagnostics
 *
 * Provides health checking and diagnostics for Stellar RPC servers
 * using the existing RpcClient.
 *
 * @packageDocumentation
 */

import { RpcClient, type HealthInfo } from "../rpc/client.js";

/**
 * Result of a single health check operation.
 *
 * @public
 */
export interface HealthCheckResult {
  /** The underlying health information from the RPC server. */
  health: HealthInfo;
  /** Whether the RPC server reported healthy status. */
  isHealthy: boolean;
  /** Timestamp when the check was performed (milliseconds since epoch). */
  checkedAt: number;
}

/**
 * Configuration options for the HealthChecker.
 *
 * @public
 */
export interface HealthCheckerConfig {
  /** Interval between health checks in milliseconds. Default: 1000ms. */
  pollIntervalMs?: number;
  /** Maximum time to wait for healthy status in milliseconds. Default: 60000ms. */
  timeoutMs?: number;
}

/**
 * Default health checker configuration.
 */
const DEFAULT_CONFIG: Required<HealthCheckerConfig> = {
  pollIntervalMs: 1000,
  timeoutMs: 60_000,
};

/**
 * Error thrown when health check polling times out.
 *
 * This is a library-owned error type distinct from RPC errors.
 * The RPC service is not failed — health checking simply stopped waiting.
 *
 * @public
 */
export class HealthCheckTimeoutError extends Error {
  public readonly timeoutMs: number;
  public readonly attempts: number;
  public readonly lastHealth?: HealthInfo;

  constructor(message: string, options: {
    timeoutMs: number;
    attempts: number;
    lastHealth?: HealthInfo;
  }) {
    super(message);
    this.name = "HealthCheckTimeoutError";
    this.timeoutMs = options.timeoutMs;
    this.attempts = options.attempts;
    this.lastHealth = options.lastHealth;
  }
}

/**
 * Validates and normalizes the health checker configuration.
 *
 * @param config - Raw configuration from the user.
 * @returns Validated configuration with defaults applied.
 * @throws {TypeError} If any configuration value is invalid.
 */
function validateConfig(config: HealthCheckerConfig = {}): Required<HealthCheckerConfig> {
  const pollIntervalMs = config.pollIntervalMs ?? DEFAULT_CONFIG.pollIntervalMs;
  const timeoutMs = config.timeoutMs ?? DEFAULT_CONFIG.timeoutMs;

  if (!Number.isInteger(pollIntervalMs) || pollIntervalMs <= 0) {
    throw new TypeError("pollIntervalMs must be a positive integer");
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) {
    throw new TypeError("timeoutMs must be a positive integer");
  }
  if (pollIntervalMs > timeoutMs) {
    throw new TypeError("pollIntervalMs cannot exceed timeoutMs");
  }

  return { pollIntervalMs, timeoutMs };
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
 * HealthChecker polls an RPC server for health status and ledger range.
 *
 * It uses an existing RpcClient to perform health checks and wait for
 * the RPC service to report a healthy status.
 *
 * @public
 */
export class HealthChecker {
  private readonly client: RpcClient;
  private readonly config: Required<HealthCheckerConfig>;

  /**
   * Creates a new HealthChecker.
   *
   * @param client - The RPC client to use for health checks.
   * @param config - Optional health checker configuration.
   */
  constructor(client: RpcClient, config: HealthCheckerConfig = {}) {
    this.client = client;
    this.config = validateConfig(config);
  }

  /**
   * Performs a single health check against the RPC server.
   *
   * @returns Health check result with underlying health info and status.
   * @throws {RpcConnectionError} If the RPC server cannot be reached.
   * @throws {RpcRequestError} If the RPC returns an error response.
   * @throws {RpcError} For unexpected RPC errors.
   */
  async checkHealth(): Promise<HealthCheckResult> {
    const health = await this.client.getHealth();
    return {
      health,
      isHealthy: health.isHealthy,
      checkedAt: Date.now(),
    };
  }

  /**
   * Waits for the RPC server to report healthy status.
   *
   * Polls the RPC server at the configured interval until the server
   * reports healthy or the timeout is reached.
   *
   * - Returns immediately if the first check reports healthy.
   * - Continues polling on unhealthy responses.
   * - Propagates RPC errors immediately without retry.
   * - Throws HealthCheckTimeoutError if timeout is reached.
   *
   * @param timeoutMs - Optional timeout override in milliseconds.
   * @returns Health information when the server reports healthy.
   * @throws {HealthCheckTimeoutError} If the timeout is reached before healthy status.
   * @throws {RpcConnectionError} If the RPC server cannot be reached.
   * @throws {RpcRequestError} If the RPC returns an error response.
   * @throws {RpcError} For unexpected RPC errors.
   */
  async waitForHealthy(timeoutMs?: number): Promise<HealthInfo> {
    const effectiveTimeout = timeoutMs ?? this.config.timeoutMs;

    // Validate override if provided
    if (timeoutMs !== undefined) {
      if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) {
        throw new TypeError("timeoutMs must be a positive integer");
      }
    }

    const { pollIntervalMs } = this.config;
    const startTime = Date.now();
    let attempts = 0;
    let lastHealth: HealthInfo | undefined;

    while (true) {
      // Check timeout
      const elapsed = Date.now() - startTime;
      if (elapsed >= effectiveTimeout) {
        throw new HealthCheckTimeoutError(
          `Health check timed out after ${effectiveTimeout}ms waiting for RPC server to become healthy`,
          { timeoutMs: effectiveTimeout, attempts, lastHealth }
        );
      }

      attempts++;

      // Fetch health status
      const health = await this.client.getHealth();
      lastHealth = health;

      // Healthy — return immediately
      if (health.isHealthy) {
        return health;
      }

      // Unhealthy — calculate remaining time before next poll
      const remainingTime = effectiveTimeout - (Date.now() - startTime);

      // If we'd exceed timeout on next poll, stop now
      if (remainingTime <= 0) {
        throw new HealthCheckTimeoutError(
          `Health check timed out after ${effectiveTimeout}ms waiting for RPC server to become healthy`,
          { timeoutMs: effectiveTimeout, attempts, lastHealth }
        );
      }

      // Sleep for the poll interval or remaining time, whichever is shorter
      const sleepMs = Math.min(pollIntervalMs, remainingTime);
      await delay(sleepMs);
    }
  }

  /**
   * Gets the ledger range from the RPC server's health endpoint.
   *
   * @returns Object containing the latest and oldest ledger sequences.
   * @throws {RpcConnectionError} If the RPC server cannot be reached.
   * @throws {RpcRequestError} If the RPC returns an error response.
   * @throws {RpcError} For unexpected RPC errors.
   */
  async getLedgerRange(): Promise<{ latest: number; oldest: number }> {
    const health = await this.client.getHealth();
    return {
      latest: health.latestLedger,
      oldest: health.oldestLedger,
    };
  }

  /**
   * Returns the RPC client used by this health checker.
   */
  getClient(): RpcClient {
    return this.client;
  }

  /**
   * Returns the effective health checker configuration.
   */
  getConfig(): Required<HealthCheckerConfig> {
    return { ...this.config };
  }
}

/**
 * Creates a new HealthChecker with a new RpcClient.
 *
 * Convenience function for one-shot health checking without reusing a client.
 *
 * @param rpcConfig - Configuration for the underlying RPC client.
 * @param healthConfig - Optional health checker configuration.
 * @returns A new HealthChecker instance.
 * @public
 */
export function createHealthChecker(
  rpcConfig: import("../rpc/client.js").RpcClientConfig,
  healthConfig: HealthCheckerConfig = {}
): HealthChecker {
  const client = new RpcClient(rpcConfig);
  return new HealthChecker(client, healthConfig);
}