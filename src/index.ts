/**
 * Stellar QA Lab — TypeScript-first integration-testing toolkit for Stellar applications.
 * @packageDocumentation
 */

export const version = "0.0.1";

/**
 * Returns a greeting message for testing purposes.
 */
export function greet(name: string): string {
  return `Hello, ${name}! Welcome to Stellar QA Lab.`;
}

// ============================================================================
// Transaction Types
// ============================================================================

export {
  TransactionStatus,
  type TransactionOutcome,
  type TransactionLookupResult,
  isPending,
  isSuccessful,
  isFailed,
  isNotFound,
  isTerminal,
  getOutcome,
} from "./transaction/types.js";

// ============================================================================
// RPC Client
// ============================================================================

export {
  RpcClient,
  createRpcClient,
  type RpcClientConfig,
  type HealthInfo,
  RpcConnectionError,
  RpcRequestError,
  RpcError,
} from "./rpc/client.js";

// ============================================================================
// Transaction Monitor
// ============================================================================

export {
  TransactionMonitor,
  createTransactionMonitor,
  type MonitorConfig,
  MonitorTimeoutError,
  MonitorMaxAttemptsError,
} from "./monitor/transaction-monitor.js";

// ============================================================================
// Health Diagnostics
// ============================================================================

export {
  HealthChecker,
  createHealthChecker,
  type HealthCheckResult,
  type HealthCheckerConfig,
  HealthCheckTimeoutError,
} from "./diagnostics/health-checker.js";

// ============================================================================
// Account Inspection
// ============================================================================

export {
  AccountStatus,
  type AccountInspectionResult,
  type NativeBalance,
  type AccountInspectorConfig,
  accountExists,
  accountNotFound,
} from "./account/types.js";

export {
  AccountInspector,
  createAccountInspector,
} from "./account/account-inspector.js";
