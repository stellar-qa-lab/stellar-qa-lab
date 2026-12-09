# Stellar QA Lab

**TypeScript-first integration-testing toolkit for Stellar applications.**

Stellar QA Lab provides typed, read-only utilities for testing Stellar application integrations against real Stellar infrastructure. It builds on the official Stellar SDK (`@stellar/stellar-sdk`) and complements it; it does not replace the SDK, Stellar RPC, Horizon, Soroban contract unit-testing frameworks, or Stellar Laboratory/block explorers.

## Current Development Status

**Early development (pre-1.0.0).** The package is not yet published to npm. The functionality described below is implemented and covered by the test suite, but the project intentionally remains early-stage and does not yet provide a stable public API guarantee.

The package root also exports `version` and `greet()` as package smoke-test helpers.

## Implemented Capabilities

### RPC health diagnostics

- `RpcClient.getHealth()` wraps the SDK's RPC health call and returns a library-owned `HealthInfo` object with `latestLedger`, `oldestLedger`, `ledgerRetentionWindow`, and `isHealthy`.
- `HealthChecker.checkHealth()` returns the health information together with an `isHealthy` flag and a `checkedAt` timestamp.
- `HealthChecker.getLedgerRange()` returns the RPC server's `{ latest, oldest }` ledger range.
- `HealthChecker.waitForHealthy()` polls until the server reports healthy or a timeout is reached.

### Transaction lookup and monitoring

- `RpcClient.getTransaction(hash)` maps the SDK's `SUCCESS`, `FAILED`, and `NOT_FOUND` responses into a library-owned discriminated union, `TransactionLookupResult`.
- Lookup results preserve the transaction hash and relevant metadata such as ledger, creation time, application order, return value, and failure reason. A `NOT_FOUND` result includes the RPC's retention-window information.
- `TransactionStatus` and the type guards `isPending`, `isSuccessful`, `isFailed`, `isNotFound`, and `isTerminal` make status handling explicit. `getOutcome()` extracts the outcome of a terminal result.
- `TransactionMonitor.waitForTransaction(hash)` polls `getTransaction()` until the transaction reaches `SUCCESS` or `FAILED`, or until a configured timeout or attempt limit is reached. It does not fabricate a terminal status from `NOT_FOUND`.

### Account inspection and native XLM balance

- `AccountInspector.getAccount(publicKey)` reads an account ledger entry through Soroban RPC and returns a discriminated result:
  - `EXISTS` with the account's sequence number and native XLM balance in both stroops and XLM strings.
  - `NOT_FOUND` when the account does not exist on the ledger.
- `AccountInspector.getNativeBalance(publicKey)` returns the native XLM balance as a string, or `null` when the account does not exist.
- `accountExists()` and `accountNotFound()` are type guards for account inspection results.
- The inspector accepts Ed25519 account public keys (`G...`). Muxed accounts (`M...`) are rejected because the underlying account-entry lookup does not accept them.

### Typed errors

RPC transport failures are surfaced as `RpcConnectionError`. RPC request/response failures are surfaced as `RpcRequestError`. Unexpected failures are surfaced as `RpcError`. Monitoring and health-check limits use `MonitorTimeoutError`, `MonitorMaxAttemptsError`, and `HealthCheckTimeoutError`. Each error preserves the original cause where applicable.

## Current Limitations

- **Soroban RPC only.** The library currently talks to Soroban RPC endpoints. It does not implement Horizon clients or Horizon account/balance APIs.
- **Read-only.** The library does not sign, submit, simulate, or otherwise mutate transactions. It does not handle secret keys, seed phrases, or wallet functionality.
- **Native XLM only.** Account inspection returns the native XLM balance. Issued-asset balances, trustlines, liquidity-pool shares, and multi-asset balance arrays are not implemented.
- **No assertion framework.** The library provides typed results, type guards, and `getOutcome()` so you can write assertions with your own test runner. It does not ship a separate assertion DSL.
- **No contract invocation or event APIs.** Contract simulation, invocation, event querying, and ledger-entry queries beyond the account entry are not exposed.
- **Pre-1.0 API.** Public APIs may change before a stable release.

## Technology Stack

- **Language:** TypeScript (strict mode, ESM)
- **Runtime:** Node.js ≥ 20.0.0
- **Development/test tooling:** Node.js ≥ 22.12.0 (required by Vitest 5)
- **Stellar SDK:** `@stellar/stellar-sdk@^15.1.0` as a peer dependency, chosen for Node.js ≥ 20 compatibility
- **Testing:** Vitest for unit, package-distribution, and opt-in live integration tests
- **Build:** TypeScript compiler (`tsc`)
- **Package manager:** npm

## Installation

The package is not yet published to npm. Until it is, you can build and pack it locally:

```bash
npm ci
npm run build
npm pack
```

Then install the tarball produced by `npm pack` in a consumer project, and install the peer dependency:

```bash
# Replace the path with the generated tarball
npm install /path/to/stellar-qa-lab-0.0.1.tgz
npm install @stellar/stellar-sdk
```

The package is ESM-only and exposes its public API from the package root.

## Usage

The examples below use the public package entry point. They assume Node.js ≥ 20 and an ESM context.

### RPC health

```ts
import { createRpcClient, createHealthChecker } from "stellar-qa-lab";

const client = createRpcClient({
  serverUrl: "https://soroban-testnet.stellar.org",
});

const health = await client.getHealth();
console.log(health.latestLedger, health.oldestLedger, health.isHealthy);

const checker = createHealthChecker({
  serverUrl: "https://soroban-testnet.stellar.org",
});

const result = await checker.checkHealth();
if (!result.isHealthy) {
  throw new Error("RPC endpoint is not healthy");
}

const { latest, oldest } = await checker.getLedgerRange();
const ready = await checker.waitForHealthy(30_000);
console.log(latest, oldest, ready.latestLedger);
```

### Transaction lookup and monitoring

```ts
import {
  createRpcClient,
  createTransactionMonitor,
  isNotFound,
  isSuccessful,
  isFailed,
} from "stellar-qa-lab";

const txHash = "0000000000000000000000000000000000000000000000000000000000000000";

const client = createRpcClient({
  serverUrl: "https://soroban-testnet.stellar.org",
});

const lookup = await client.getTransaction(txHash);
if (isNotFound(lookup)) {
  console.log("Not found in the RPC retention window");
}

const monitor = createTransactionMonitor(
  { serverUrl: "https://soroban-testnet.stellar.org" },
  { pollIntervalMs: 1000, timeoutMs: 30_000, maxAttempts: 10 }
);

const terminal = await monitor.waitForTransaction(txHash);

if (isSuccessful(terminal)) {
  console.log("Succeeded in ledger", terminal.ledger, terminal.returnValue);
} else if (isFailed(terminal)) {
  console.log("Failed:", terminal.failureReason);
}
```

### Account inspection

```ts
import {
  createRpcClient,
  AccountInspector,
  accountExists,
} from "stellar-qa-lab";

const client = createRpcClient({
  serverUrl: "https://soroban-testnet.stellar.org",
});

const inspector = new AccountInspector(client);
const account = await inspector.getAccount("G...");

if (accountExists(account)) {
  console.log("Sequence:", account.sequenceNumber);
  console.log("Native balance:", account.nativeBalance.xlm, "XLM");
  console.log("Stroops:", account.nativeBalance.stroops);
} else {
  console.log("Account does not exist");
}

const balance = await inspector.getNativeBalance("G...");
console.log(balance); // string | null
```

### Error handling

```ts
import { createRpcClient, RpcConnectionError, RpcRequestError } from "stellar-qa-lab";

const client = createRpcClient({
  serverUrl: "https://soroban-testnet.stellar.org",
});

try {
  await client.getHealth();
} catch (error) {
  if (error instanceof RpcConnectionError) {
    // Transport, DNS, or connection failure
  } else if (error instanceof RpcRequestError) {
    // RPC returned a bad request or response
  }
}
```

Unexpected RPC failures use `RpcError`. Monitoring limits use `MonitorTimeoutError` and `MonitorMaxAttemptsError`, and health polling limits use `HealthCheckTimeoutError`.

## Development Setup

From a clone of this repository:

```bash
cd stellar-qa-lab

# Install dependencies
npm ci

# Type-check
npm run typecheck

# Run unit tests
npm run test

# Build the project
npm run build
```

## Available Scripts

| Script | Description |
|--------|-------------|
| `npm run build` | Compile TypeScript to `dist/` |
| `npm run test` | Run unit tests (excludes package verification and live integration tests) |
| `npm run test:package` | Build, pack, and install the package in a temporary consumer project to verify the published entry points |
| `npm run test:integration` | Run opt-in integration tests against a live Stellar RPC endpoint |
| `npm run typecheck` | Type-check without emitting files |

## Testing

### Unit tests

`npm run test` runs the unit suite in `src/**/*.test.ts` and does not require network access. It intentionally excludes package-distribution verification and live integration tests.

### Package verification

`npm run test:package` builds the package, packs it, installs the tarball into a temporary consumer project, and verifies the root entry point, exported values, type declarations, and package metadata. It requires npm registry access for the consumer install and does not modify the repository root.

### Live integration tests (opt-in)

`npm run test:integration` runs the integration suite in `tests/integration/` against a real Stellar Soroban RPC endpoint.

```bash
# Optional: override the default RPC endpoint
export STELLAR_RPC_URL="https://soroban-testnet.stellar.org"

# Optional: inspect a known existing account during the live account test
export STELLAR_TEST_ACCOUNT="G..."

npm run test:integration
```

If `STELLAR_RPC_URL` is not set, the suite uses `https://soroban-testnet.stellar.org`. If `STELLAR_TEST_ACCOUNT` is not set, the existing-account test is skipped; the invalid-key and deterministic absent-account tests still run. Integration tests require network access and may be affected by public endpoint availability. They do not require secret keys or signing credentials.

The CI workflow in `.github/workflows/ci.yml` runs type-checking, unit tests, the build, and package verification. Live integration tests are not part of CI.

## Project Structure

```text
stellar-qa-lab/
├── src/
│   ├── index.ts                      # Public package entry point
│   ├── index.test.ts                 # Public API surface tests
│   ├── account/
│   │   ├── account-inspector.ts      # Account inspection and native XLM balance
│   │   ├── account-inspector.test.ts
│   │   └── types.ts                  # Account result types and type guards
│   ├── diagnostics/
│   │   ├── health-checker.ts         # RPC health diagnostics
│   │   └── health-checker.test.ts
│   ├── monitor/
│   │   ├── transaction-monitor.ts    # Transaction polling monitor
│   │   └── transaction-monitor.test.ts
│   ├── rpc/
│   │   ├── client.ts                 # Typed RPC client wrapper and error types
│   │   ├── client.test.ts
│   │   ├── transaction.ts            # SDK transaction response mapping
│   │   └── transaction.test.ts
│   ├── transaction/
│   │   ├── types.ts                  # Transaction status, results, and type guards
│   │   └── types.test.ts
│   └── package-verification.test.ts  # Package-distribution verification
├── tests/
│   └── integration/
│       ├── account-inspection.test.ts
│       ├── rpc-health.test.ts
│       └── transaction-lookup.test.ts
├── .github/workflows/ci.yml
├── package.json
├── package-lock.json
├── tsconfig.json
├── vitest.config.ts                  # Unit test configuration
├── vitest.package.config.ts          # Package verification configuration
├── vitest.integration.config.ts      # Integration test configuration
├── .gitignore
├── SDK_COMPATIBILITY_REPORT.md       # Historical SDK compatibility research
├── LICENSE
├── README.md
├── CONTRIBUTING.md
├── CODE_OF_CONDUCT.md
└── SECURITY.md
```

`dist/` and `node_modules/` are generated and gitignored.

## Contributing

Please read [CONTRIBUTING.md](./CONTRIBUTING.md) for development prerequisites, local setup, testing requirements, and code quality expectations.

## License

This project is licensed under the MIT License — see [LICENSE](./LICENSE) for details.

## Security

Please read [SECURITY.md](./SECURITY.md) for responsible vulnerability disclosure guidance and supported reporting channels.

## Code of Conduct

This project follows the [Contributor Covenant](./CODE_OF_CONDUCT.md). By participating, you are expected to uphold this code.
