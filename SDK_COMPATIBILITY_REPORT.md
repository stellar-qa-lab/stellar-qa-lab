# Stellar SDK Compatibility Verification Report

> **Historical document.** This report records SDK compatibility research performed during initial project planning on 2026-12-09. It is not the current architecture specification. The compatibility findings remain useful, but several architectural questions below have since been decided. For current behavior, see `README.md` and `src/`. The task label below is retained as written.

**Task:** Task 0.6 — Verify Stellar SDK Compatibility  
**Date:** 2026-12-09  
**SDK Version Analyzed:** `@stellar/stellar-sdk@17.5.0` (latest) and `@stellar/stellar-sdk@15.1.0` (last Node.js ≥20 compatible)

---

## 1. SDK Identification & Node.js Compatibility

### 1.1 Current Official Release
- **Latest version:** `17.5.0` (published 2026-12-02)
- **License:** Apache-2.0
- **Repository:** https://github.com/stellar/js-stellar-sdk
- **Package:** `@stellar/stellar-sdk`

### 1.2 Node.js Version Requirements

| SDK Version | Node.js Requirement | Compatible with Project (≥20.0.0)? |
|-------------|---------------------|-----------------------------------|
| 17.5.0 (latest) | `>=22.12.0` | ❌ **NO** |
| 16.4.1 (LTS) | `>=22.0.0` | ❌ **NO** |
| 15.1.0 | `>=20.0.0` | ✅ **YES** |
| 14.6.1 | `>=20.0.0` | ✅ **YES** |

### 1.3 Version Recommendation (Adopted)

**Status:** Adopted. The project uses `@stellar/stellar-sdk@^15.1.0` as a peer dependency.

**Recommendation:** Use `@stellar/stellar-sdk@^15.1.0` (or `^14.6.1`) as a **peer dependency** with a documented requirement for users to install it themselves.

**Rationale:**
- The project declares `node: ">=20.0.0"` in `package.json`
- SDK v16+ requires Node.js ≥22, which would force a breaking change to the project's engine requirement
- v15.1.0 is the latest version supporting Node.js ≥20
- Using a peer dependency avoids forcing a specific version on consumers and aligns with the SDK's own migration pattern (major versions track protocol upgrades)

**Alternative:** Upgrade project to `node: ">=22.12.0"` and use `@stellar/stellar-sdk@^17.5.0`. This requires explicit maintainer approval.

**Outcome:** The peer-dependency option was adopted. The SDK was not upgraded to v17, and the package runtime engine remains Node.js ≥20.

---

## 2. Soroban RPC API Verification

### 2.1 Creating an RPC Server/Client

```typescript
import { Server } from '@stellar/stellar-sdk/rpc';
// or
import { RpcServer as Server } from '@stellar/stellar-sdk/rpc';

const server = new Server(serverURL, opts?);
// serverURL: string (e.g., "https://soroban-testnet.stellar.org")
// opts?: {
//   allowHttp?: boolean;        // default: false (must be false in production)
//   timeout?: number;           // ms, max 2147483647, 0 = no limit
//   headers?: Record<string, string>;
// }
```

**Key Properties:**
- `server.serverURL: URL` — readonly
- `server.httpClient: HttpClient` — Axios-compatible client with interceptors

### 2.2 Checking RPC Connectivity

```typescript
// Health check (recommended)
const health = await server.getHealth();
// Returns: Api.GetHealthResponse
// {
//   status: "healthy",
//   latestLedger: number,
//   ledgerRetentionWindow: number,
//   oldestLedger: number
// }

// Alternative: getNetwork() for network metadata
const network = await server.getNetwork();
// Returns: Api.GetNetworkResponse
// { friendbotUrl?, passphrase, protocolVersion }

// Alternative: getLatestLedger()
const latest = await server.getLatestLedger();
// Returns: Api.GetLatestLedgerResponse
// { id, sequence, protocolVersion, closeTime, headerXdr, metadataXdr }
```

### 2.3 Retrieving a Transaction by Hash

```typescript
const tx = await server.getTransaction(hash: string);
// Returns: Api.GetTransactionResponse (discriminated union)
//   - GetSuccessfulTransactionResponse (status: "SUCCESS")
//   - GetFailedTransactionResponse (status: "FAILED")
//   - GetMissingTransactionResponse (status: "NOT_FOUND")

// Raw version (base64 XDR strings):
const rawTx = await server._getTransaction(hash: string);
// Returns: Api.RawGetTransactionResponse
```

### 2.4 Transaction Response Statuses (Verified)

```typescript
enum GetTransactionStatus {
  SUCCESS = "SUCCESS",
  NOT_FOUND = "NOT_FOUND",
  FAILED = "FAILED"
}
```

**Response Structure (common fields):**
- `status: GetTransactionStatus`
- `txHash: string`
- `latestLedger: number`
- `latestLedgerCloseTime: number` (unix timestamp)
- `oldestLedger: number`
- `oldestLedgerCloseTime: number`

**Additional fields when status is SUCCESS or FAILED:**
- `ledger: number` — ledger sequence containing the transaction
- `createdAt: number` — unix timestamp of inclusion
- `applicationOrder: number` — index within ledger
- `feeBump: boolean`
- `envelopeXdr: TransactionEnvelope` (parsed XDR)
- `resultXdr: TransactionResult` (parsed XDR)
- `resultMetaXdr: TransactionMeta` (parsed XDR)
- `diagnosticEventsXdr?: DiagnosticEvent[]` (optional, requires server config)
- `events: TransactionEvents` — { transactionEventsXdr: TransactionEvent[], contractEventsXdr: ContractEvent[][] }
- `returnValue?: ScVal` (only on SUCCESS)

### 2.5 Handling Response Types

**Type Guards (provided by SDK):**
```typescript
// No built-in type guards for GetTransactionResponse variants
// Must discriminate manually:
if (tx.status === Api.GetTransactionStatus.SUCCESS) {
  // tx is GetSuccessfulTransactionResponse
  console.log(tx.returnValue);
} else if (tx.status === Api.GetTransactionStatus.FAILED) {
  // tx is GetFailedTransactionResponse
  console.log(tx.resultXdr);
} else {
  // tx is GetMissingTransactionResponse
  console.log("Not found");
}
```

### 2.6 Polling Behaviour (Built-in)

```typescript
// Built-in polling with configurable attempts and sleep strategy
const result = await server.pollTransaction(hash, {
  attempts?: number,        // default: 5
  sleepStrategy?: SleepStrategy // default: BasicSleepStrategy (1s fixed)
});

// Sleep strategies provided:
import { BasicSleepStrategy, LinearSleepStrategy } from '@stellar/stellar-sdk/rpc';
// BasicSleepStrategy(iter) => 1000ms
// LinearSleepStrategy(iter) => iter * 1000ms
```

**Polling Returns:** `Api.GetTransactionResponse` — final state after SUCCESS/FAILED or last attempt.

### 2.7 RPC Errors & Timeouts

**Error Hierarchy (shared with Horizon):**
```
Error
  └── NetworkError (base for all server errors)
        ├── NotFoundError (404)
        ├── BadResponseError (invalid response)
        └── TransactionFailedError (Horizon-specific, tx_failed)
```

**RPC-specific considerations:**
- RPC uses JSON-RPC 2.0 over HTTP POST
- Errors may be JSON-RPC error responses with `code`, `message`, `data`
- Timeout controlled via `server.httpClient.defaults.timeout` or constructor `opts.timeout`
- No SDK-specific `RpcError` class — uses generic `Error` or `NetworkError` for transport failures

**Recommended handling:**
```typescript
try {
  const tx = await server.getTransaction(hash);
  // Check tx.status for NOT_FOUND/SUCCESS/FAILED
} catch (err) {
  if (err instanceof NetworkError) {
    // Transport/HTTP error - check err.getResponse()
  } else {
    // Unexpected error
  }
}
```

---

## 3. Horizon API Verification

### 3.1 Creating a Horizon Server

```typescript
import { Server } from '@stellar/stellar-sdk/horizon';
// or
import { HorizonServer as Server } from '@stellar/stellar-sdk/horizon';

const server = new Server(serverURL, opts?);
// serverURL: string (e.g., "https://horizon-testnet.stellar.org")
// opts?: {
//   allowHttp?: boolean;  // default: false
//   appName?: string;     // sets X-App-Name header
// }
```

### 3.2 Account Retrieval

```typescript
const account = await server.loadAccount(accountId: string);
// Returns: AccountResponse (extends HorizonApi.AccountResponse)
// Key fields:
// - id: string (account ID)
// - sequence: string (sequence number)
// - balances: BalanceLine[] (array of native, credit, liquidity pool balances)
// - signers: AccountSigner[]
// - data: Record<string, string>
// - thresholds, flags, sponsor info
```

### 3.3 Account Balance Access

```typescript
// Via loadAccount()
const account = await server.loadAccount(accountId);
for (const balance of account.balances) {
  // balance is BalanceLine (discriminated union):
  // - BalanceLineNative: { balance, asset_type: "native", buying_liabilities, selling_liabilities }
  // - BalanceLineAsset: { balance, limit, asset_type, asset_code, asset_issuer, ... }
  // - BalanceLineLiquidityPool: { balance, liquidity_pool_id, asset_type: "liquidity_pool_shares", ... }
}

// Alternative: RPC server.getAssetBalance() for specific asset
const balance = await rpcServer.getAssetBalance(address, asset, networkPassphrase?);
// Returns: Api.BalanceResponse { latestLedger, balanceEntry? }
// balanceEntry: { amount, authorized, clawback, authorizedToMaintainLiabilities, ... }
```

### 3.4 Horizon vs Soroban RPC — Responsibility Mapping

| Capability | Primary Source | Rationale |
|------------|----------------|-----------|
| **Transaction submission & polling** | Soroban RPC | RPC is the modern endpoint for Soroban transactions; `getTransaction`/`pollTransaction` are RPC-native |
| **Transaction status (SUCCESS/FAILED/NOT_FOUND)** | Soroban RPC | `Api.GetTransactionStatus` enum is RPC-specific |
| **Account existence & sequence number** | **Both** | Horizon: `loadAccount()`; RPC: `getAccount()` / `getAccountEntry()` |
| **Account balances (all assets)** | **Horizon** | `AccountResponse.balances` returns complete balance array in one call |
| **Single asset balance (account or contract)** | Soroban RPC | `getAssetBalance()` works for both accounts and contracts |
| **Contract data / ledger entries** | Soroban RPC | `getLedgerEntries()`, `getContractData()`, `getContractInstance()` |
| **Transaction simulation** | Soroban RPC | `simulateTransaction()`, `prepareTransaction()` |
| **Events & diagnostics** | Soroban RPC | `getEvents()`, `queryEvents()`, `getTransaction().diagnosticEventsXdr` |
| **Historical transactions (paging)** | Horizon | `server.transactions().forAccount().call()` with cursor pagination |
| **Effects & operations** | Horizon | Rich effect/operation types with call builders |
| **Trade/DEX data** | Horizon | `orderbook()`, `trades()`, `tradeAggregation()` |
| **Path payments** | Horizon | `strictReceivePaths()`, `strictSendPaths()` |
| **Network passphrase / friendbot** | **Both** | RPC: `getNetwork()`; Horizon: `root()` + friendbot builder |
| **Health / connectivity** | **Both** | RPC: `getHealth()`; Horizon: `root()` / `fetchBaseFee()` |

**Key insight at the time of research:** For the capabilities then under consideration:
- **Transaction lifecycle** → Soroban RPC (primary)
- **Account inspection & balance assertions** → Horizon for traditional accounts; Soroban RPC for contracts and specific asset queries
- **RPC diagnostics** → Soroban RPC (`getHealth`, `getVersionInfo`, `getFeeStats`)

**Implementation outcome:** The implemented account inspector uses Soroban RPC `getAccountEntry()` for account existence and native XLM balances only. Horizon support and issued-asset balance queries were not implemented.

---

## 4. Transaction Lifecycle Documentation

### 4.1 Actual Transaction Response Types

```typescript
// From Api namespace (verified from api.d.ts)
type GetTransactionResponse = 
  | GetSuccessfulTransactionResponse  // status: "SUCCESS"
  | GetFailedTransactionResponse      // status: "FAILED"  
  | GetMissingTransactionResponse;    // status: "NOT_FOUND"

// SendTransactionStatus (for submit):
type SendTransactionStatus = "PENDING" | "DUPLICATE" | "TRY_AGAIN_LATER" | "ERROR";

interface SendTransactionResponse {
  status: SendTransactionStatus;
  hash: string;
  latestLedger: number;
  latestLedgerCloseTime: number;
  errorResult?: TransactionResult;      // only on ERROR
  diagnosticEvents?: DiagnosticEvent[]; // only on ERROR
}
```

### 4.2 Status Values

| Context | Status Values |
|---------|---------------|
| `getTransaction` / `pollTransaction` | `SUCCESS`, `FAILED`, `NOT_FOUND` |
| `sendTransaction` | `PENDING`, `DUPLICATE`, `TRY_AGAIN_LATER`, `ERROR` |
| `simulateTransaction` | Success / Error / Restore (discriminated via `isSimulationSuccess`, `isSimulationError`, `isSimulationRestore`) |

### 4.3 Important Response Fields

**GetTransactionResponse (all variants):**
- `txHash` — hex-encoded transaction hash
- `latestLedger` / `latestLedgerCloseTime` — RPC's latest known ledger
- `oldestLedger` / `oldestLedgerCloseTime` — RPC's retention window start

**Success/Failed only:**
- `ledger` — ledger sequence containing transaction
- `createdAt` — unix timestamp of ledger close
- `applicationOrder` — transaction index in ledger
- `envelopeXdr` — full transaction envelope (parsed)
- `resultXdr` — transaction result (parsed)
- `resultMetaXdr` — transaction metadata (parsed)
- `events` — transaction + contract events (parsed)

**Success only:**
- `returnValue` — ScVal return value from contract invocation

### 4.4 Recommended Polling Behaviour (Per Official Docs)

```typescript
// Official pattern from Stellar docs:
const response = await server.sendTransaction(tx);
if (response.status === "ERROR") {
  // Handle submission rejection immediately
  throw new Error("Transaction rejected by network");
}

// Poll until SUCCESS or FAILED
let result = await server.pollTransaction(response.hash, {
  attempts: 50,           // ~50 seconds with default 1s interval
  sleepStrategy: LinearSleepStrategy // increasing backoff
});

if (result.status === "NOT_FOUND") {
  // Transaction not found within retention window
  // Check getHealth() to see if oldestLedger > tx ledger
  // Result is UNKNOWN, not FAILED — do not resubmit blindly
} else if (result.status === "SUCCESS") {
  // Verify result.returnValue, events, etc.
} else if (result.status === "FAILED") {
  // Inspect resultXdr, diagnosticEventsXdr for failure reason
}
```

**Official guidance (from stellar.org):**
- Poll until `SUCCESS` or `FAILED`
- If `NOT_FOUND` after `maxTime` (transaction timeout) passes, transaction can never succeed
- Default retention: ~7 days (120,960 ledgers)
- Use `getHealth()` to verify RPC's `oldestLedger` vs expected ledger

### 4.5 Timeout & Retry Considerations

| Operation | Timeout Control | Retry Strategy |
|-----------|-----------------|----------------|
| `sendTransaction` | `SUBMIT_TRANSACTION_TIMEOUT` (60s default) / `opts.timeout` | No auto-retry; `TRY_AGAIN_LATER` means resubmit same tx |
| `getTransaction` | `opts.timeout` / `httpClient.defaults.timeout` | Application-level polling via `pollTransaction` |
| `pollTransaction` | Per-request timeout; total = attempts × interval | Built-in; configurable `attempts` and `sleepStrategy` |
| `simulateTransaction` | `opts.timeout` | No auto-retry; caller decides |
| Network errors | `httpClient.defaults.timeout` | Caller implements retry with backoff |

---

## 5. Architecture Recommendation (Historical Proposal)

> This section was a proposal from the research phase, not a description of the current repository. The implemented layout differs: modules live under `src/rpc/`, `src/transaction/`, `src/monitor/`, `src/diagnostics/`, and `src/account/`. There is no `horizon/` or `shared/` directory, and no standalone `assertions.ts`. See `README.md` for the actual project structure.

### 5.1 Clean Separation of Concerns

```
stellar-qa-lab/
├── src/
│   ├── rpc/
│   │   ├── client.ts          # Soroban RPC wrapper (Server + types)
│   │   ├── connectivity.ts    # getHealth, getNetwork, getVersionInfo
│   │   ├── transaction.ts     # getTransaction, pollTransaction, status mapping
│   │   └── errors.ts          # RPC-specific error normalization
│   ├── horizon/
│   │   ├── client.ts          # Horizon wrapper (HorizonServer + types)
│   │   ├── account.ts         # loadAccount, balance access
│   │   └── errors.ts          # Horizon-specific error normalization
│   ├── shared/
│   │   ├── errors.ts          # Base error classes, discriminated unions
│   │   ├── types.ts           # Common types (Asset, Address, NetworkPassphrase)
│   │   └── retry.ts           # Retry/timeout utilities
│   ├── transaction/
│   │   ├── monitor.ts         # High-level transaction lifecycle (poll + assert)
│   │   ├── status.ts          # Status mapping, result interpretation
│   │   └── assertions.ts      # Test assertions for tx outcomes
│   ├── account/
│   │   ├── inspector.ts       # Account existence, balance assertions
│   │   └── source.ts          # Discriminates Horizon vs RPC for balance queries
│   └── index.ts               # Public API exports
```

### 5.2 Responsibility Assignment

| Component | Delegates to SDK | Owns (Stellar QA Lab) |
|-----------|------------------|----------------------|
| **RPC Client** | `Server` construction, `getHealth`, `getTransaction`, `pollTransaction`, `sendTransaction`, `simulateTransaction` | Connection options, default timeouts, error wrapping, health check helpers |
| **Horizon Client** | `HorizonServer` construction, `loadAccount`, call builders | Account lookup helpers, balance filtering, pagination helpers |
| **Transaction Monitor** | `pollTransaction`, `getTransaction` | Polling configuration, timeout policies, status → outcome mapping, assertions |
| **Account Inspector** | `loadAccount` (Horizon), `getAssetBalance`/`getAccountEntry` (RPC) | Source selection logic, balance assertion helpers, multi-asset queries |
| **Error Handling** | `NetworkError`, `NotFoundError`, `BadResponseError`, `TransactionFailedError` | Discriminated error types, context enrichment, retry classification |

### 5.3 Proposed Error Hierarchy (Not Implemented as Written)

```typescript
// shared/errors.ts
export abstract class QALabError extends Error {
  constructor(message: string, public readonly cause?: Error) { super(message); }
}

export class RPCConnectionError extends QALabError { /* wraps NetworkError */ }
export class RPCTimeoutError extends QALabError { /* wraps timeout */ }
export class TransactionNotFoundError extends QALabError { /* NOT_FOUND after polling */ }
export class TransactionFailedError extends QALabError { 
  constructor(public readonly txResponse: GetFailedTransactionResponse) { ... }
}
export class TransactionStatusError extends QALabError { 
  /* unexpected status, e.g., PENDING after timeout */
}
export class AccountNotFoundError extends QALabError { /* wraps NotFoundError */ }
export class BalanceAssertionError extends QALabError {
  constructor(public readonly expected: Balance, public readonly actual: Balance) { ... }
}
```

**Implementation outcome:** The library uses `RpcConnectionError`, `RpcRequestError`, `RpcError`, `MonitorTimeoutError`, `MonitorMaxAttemptsError`, and `HealthCheckTimeoutError` instead of the hierarchy sketched above. It does not include a `BalanceAssertionError` or a standalone assertions module.

---

## 6. Risks & Questions (Historical)

### 6.1 Confirmed Risks

| Risk | Impact | Mitigation |
|------|--------|------------|
| **Node.js version mismatch** | Project requires ≥20, SDK latest requires ≥22.12 | Use peer dependency on `@stellar/stellar-sdk@^15.1.0` OR upgrade project engines (requires approval) |
| **No RPC-specific error class** | SDK uses generic `NetworkError` for RPC transport errors | Wrap in `RPCConnectionError` with context |
| **No built-in type guards for `GetTransactionResponse`** | Manual discrimination required | Provide `isSuccessfulTx()`, `isFailedTx()`, `isMissingTx()` helpers |
| **Retention window limits** | `NOT_FOUND` may mean expired, not failed | Check `getHealth().oldestLedger` vs expected ledger; document clearly |
| **SDK v15 vs v17 API drift** | v17 has new methods (`queryEvents`, `getLedgers`, `getContractMethods`) | Target v15 API surface; v17-only features were left out of scope |

**Status:** The Node.js mismatch was resolved by keeping the runtime floor at Node.js ≥20, using `@stellar/stellar-sdk@^15.1.0` as a peer dependency, and requiring Node.js ≥22.12 for development and testing. Library-owned RPC error wrappers and transaction type guards were implemented. The retention-window behavior is documented in the public transaction types and the README.

### 6.2 Questions at the Time of Research

1. **Peer dependency vs bundled:** Resolved. `@stellar/stellar-sdk@^15.1.0` is a peer dependency and a development dependency.

2. **Horizon vs RPC for account balances:** Resolved for the current scope. Account inspection uses Soroban RPC `getAccountEntry()` for account existence and native XLM balances only. Horizon was not implemented.

3. **Testnet vs Mainnet passphrase handling:** Deferred. `AccountInspectorConfig.networkPassphrase` is accepted for configuration compatibility but is not used by the current native-XLM inspection path.

4. **Contract vs Account balance API:** Not implemented. The public account API returns native XLM balances only.

5. **Polling configuration defaults:** Resolved. `TransactionMonitor` defaults to a 1000 ms poll interval, a 60000 ms timeout, and no attempt limit. `HealthChecker` defaults to a 1000 ms poll interval and a 60000 ms timeout.

---

## 7. Recommended Next Task (Completed)

> **Status: completed.** This task was implemented as `src/transaction/types.ts`, with the public types and type guards exported from the package root.

**Task 1.1 — Define Transaction Lookup Contract**

- Confirm the exact SDK transaction lookup result model (verified above)
- Define the library's minimal typed boundary for transaction status/result
- Create TypeScript types for `TransactionLookupResult`, `TransactionStatus`, `TransactionOutcome`
- Do not implement polling yet

This task was the logical foundation for the transaction lifecycle work that followed and directly uses the verified SDK types documented in this report.

---

## Evidence Summary

All API signatures, types, and behaviours verified against:
- `@stellar/stellar-sdk@17.5.0` TypeScript declarations (`lib/esm/`)
- Official Stellar Developer Documentation (developers.stellar.org)
- npm registry metadata for version/engine requirements

**Key files inspected:**
- `lib/esm/rpc/api.d.ts` — RPC response types, status enums
- `lib/esm/rpc/server.d.ts` — RPC Server methods (getTransaction, pollTransaction, getHealth, getAssetBalance, etc.)
- `lib/esm/horizon/server.d.ts` — Horizon Server methods (loadAccount, call builders)
- `lib/esm/horizon/horizon_api.d.ts` — Horizon response types (AccountResponse, BalanceLine)
- `lib/esm/errors/*.d.ts` — Error hierarchy
- Official docs: getTransaction, submit-transaction-wait, Horizon account endpoint