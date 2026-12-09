/**
 * Package Distribution Verification Tests
 *
 * Validates that the npm package can be built, packed, and consumed
 * through its declared public entry point.
 *
 * These tests use a temporary directory and actual npm pack/install
 * to verify the distributable package, not just the TypeScript source.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import * as fs from "fs/promises";
import * as path from "path";
import { tmpdir } from "os";
import { execSync } from "child_process";
import { fileURLToPath } from "url";

const TEST_TIMEOUT = 120_000;

// Resolve the repository root from this test file so package verification works
// from any clone location and from any working directory.
const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("Package Distribution Verification", { timeout: TEST_TIMEOUT }, () => {
  let tempDir: string;
  let packagePath: string;
  let consumerDir: string;

  beforeAll(async () => {
    // Create a unique temporary directory for this test run
    tempDir = await fs.mkdtemp(path.join(tmpdir(), "stellar-qa-lab-pack-"));
    consumerDir = path.join(tempDir, "consumer");
    await fs.mkdir(consumerDir, { recursive: true });

    // Build the package first
    execSync("npm run build", {
      cwd: PROJECT_ROOT,
      stdio: "inherit",
    });

    // Pack directly into the temporary directory so the repository root is not
    // polluted with generated tarballs.
    const packOutput = execSync(`npm pack --pack-destination ${JSON.stringify(tempDir)}`, {
      cwd: PROJECT_ROOT,
      encoding: "utf-8",
    }).trim();
    const tarballName = packOutput.split(/\r?\n/).filter(Boolean).pop();
    if (!tarballName) {
      throw new Error("npm pack did not report a tarball name");
    }

    packagePath = path.join(tempDir, tarballName);

    // Create a minimal consumer project and install the packed package once.
    const consumerPkg = {
      name: "stellar-qa-lab-consumer-test",
      version: "0.0.0",
      type: "module",
      dependencies: {
        "@stellar/stellar-sdk": "^15.1.0",
        typescript: "^5.0.0",
      },
    };
    await fs.writeFile(
      path.join(consumerDir, "package.json"),
      JSON.stringify(consumerPkg, null, 2)
    );
    execSync(`npm install "${packagePath}"`, {
      cwd: consumerDir,
      stdio: "ignore",
    });
  }, TEST_TIMEOUT);

  afterAll(async () => {
    // Clean up temporary directory
    try {
      await fs.rm(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  });

  it("npm pack produces a valid tarball", async () => {
    const stats = await fs.stat(packagePath);
    expect(stats.isFile()).toBe(true);
    expect(stats.size).toBeGreaterThan(0);
    expect(packagePath).toMatch(/stellar-qa-lab-\d+\.\d+\.\d+\.tgz$/);
  });

  it("tarball contains expected dist files", async () => {
    // Extract and verify tarball contents
    const extractDir = path.join(tempDir, "extracted");
    await fs.mkdir(extractDir, { recursive: true });

    execSync(`tar -xzf "${packagePath}" -C "${extractDir}"`, { stdio: "ignore" });

    const packageDir = path.join(extractDir, "package");
    const distDir = path.join(packageDir, "dist");

    // Verify required entry points exist
    await expect(fs.stat(path.join(distDir, "index.js"))).resolves.toBeDefined();
    await expect(fs.stat(path.join(distDir, "index.d.ts"))).resolves.toBeDefined();

    // Verify all module dist files exist
    const expectedFiles = [
      "index.js",
      "index.d.ts",
      "transaction/types.js",
      "transaction/types.d.ts",
      "rpc/client.js",
      "rpc/client.d.ts",
      "rpc/transaction.js",
      "rpc/transaction.d.ts",
      "monitor/transaction-monitor.js",
      "monitor/transaction-monitor.d.ts",
      "diagnostics/health-checker.js",
      "diagnostics/health-checker.d.ts",
      "account/account-inspector.js",
      "account/account-inspector.d.ts",
      "account/types.js",
      "account/types.d.ts",
    ];

    for (const file of expectedFiles) {
      await expect(fs.stat(path.join(distDir, file))).resolves.toBeDefined();
    }
  });

  it("consumer can install the package and import public API", async () => {
    // Create a test file that imports the public API (values only - types erased at runtime)
    const testFile = `
import {
  // Transaction types
  TransactionStatus,
  isPending,
  isSuccessful,
  isFailed,
  isNotFound,
  isTerminal,
  getOutcome,

  // RPC Client
  RpcClient,
  createRpcClient,
  RpcConnectionError,
  RpcRequestError,
  RpcError,

  // Transaction Monitor
  TransactionMonitor,
  createTransactionMonitor,
  MonitorTimeoutError,
  MonitorMaxAttemptsError,

  // Health Diagnostics
  HealthChecker,
  createHealthChecker,
  HealthCheckTimeoutError,

  // Account Inspection
  AccountInspector,
  AccountStatus,
  createAccountInspector,
  accountExists,
  accountNotFound,

  // Package metadata
  version,
  greet,
} from "stellar-qa-lab";

// Verify all imports are available
console.log("TransactionStatus:", TransactionStatus);
console.log("isPending:", typeof isPending);
console.log("isSuccessful:", typeof isSuccessful);
console.log("isFailed:", typeof isFailed);
console.log("isNotFound:", typeof isNotFound);
console.log("isTerminal:", typeof isTerminal);
console.log("getOutcome:", typeof getOutcome);

console.log("RpcClient:", typeof RpcClient);
console.log("createRpcClient:", typeof createRpcClient);
console.log("RpcConnectionError:", typeof RpcConnectionError);
console.log("RpcRequestError:", typeof RpcRequestError);
console.log("RpcError:", typeof RpcError);

console.log("TransactionMonitor:", typeof TransactionMonitor);
console.log("createTransactionMonitor:", typeof createTransactionMonitor);
console.log("MonitorTimeoutError:", typeof MonitorTimeoutError);
console.log("MonitorMaxAttemptsError:", typeof MonitorMaxAttemptsError);

console.log("HealthChecker:", typeof HealthChecker);
console.log("createHealthChecker:", typeof createHealthChecker);
console.log("HealthCheckTimeoutError:", typeof HealthCheckTimeoutError);

console.log("AccountInspector:", typeof AccountInspector);
console.log("AccountStatus:", AccountStatus);
console.log("createAccountInspector:", typeof createAccountInspector);
console.log("accountExists:", typeof accountExists);
console.log("accountNotFound:", typeof accountNotFound);

console.log("version:", version);
console.log("greet:", typeof greet);

console.log("All imports successful!");
`;

    await fs.writeFile(path.join(consumerDir, "test-import.mjs"), testFile);

    // Run the test file with Node
    const result = execSync("node test-import.mjs", {
      cwd: consumerDir,
      encoding: "utf-8",
    });

    expect(result).toContain("TransactionStatus:");
    expect(result).toContain("isPending: function");
    expect(result).toContain("RpcClient: function");
    expect(result).toContain("createRpcClient: function");
    expect(result).toContain("TransactionMonitor: function");
    expect(result).toContain("createTransactionMonitor: function");
    expect(result).toContain("HealthChecker: function");
    expect(result).toContain("createHealthChecker: function");
    expect(result).toContain("AccountInspector: function");
    expect(result).toContain("createAccountInspector: function");
    expect(result).toContain("accountExists: function");
    expect(result).toContain("accountNotFound: function");
    expect(result).toContain("version: 0.0.1");
    expect(result).toContain("greet: function");
    expect(result).toContain("All imports successful!");
  });

  it("TypeScript consumer can type-check the public API", async () => {
    const tsConfig = {
      compilerOptions: {
        target: "ES2022",
        module: "NodeNext",
        moduleResolution: "NodeNext",
        strict: true,
        skipLibCheck: true,
        noEmit: true,
        isolatedModules: true,
        verbatimModuleSyntax: true,
      },
      include: ["*.ts"],
    };
    await fs.writeFile(
      path.join(consumerDir, "tsconfig.json"),
      JSON.stringify(tsConfig, null, 2)
    );

    const testFile = `
import {
  RpcClient,
  createRpcClient,
  RpcConnectionError,
  RpcRequestError,
  RpcError,
  TransactionMonitor,
  createTransactionMonitor,
  MonitorTimeoutError,
  MonitorMaxAttemptsError,
  HealthChecker,
  createHealthChecker,
  HealthCheckTimeoutError,
  TransactionStatus,
  isPending,
  isSuccessful,
  isFailed,
  isNotFound,
  isTerminal,
  getOutcome,
  AccountInspector,
  AccountStatus,
  createAccountInspector,
  accountExists,
  accountNotFound,
} from "stellar-qa-lab";
import type {
  RpcClientConfig,
  HealthInfo,
  MonitorConfig,
  HealthCheckerConfig,
  HealthCheckResult,
  TransactionLookupResult,
  TransactionOutcome,
  AccountInspectionResult,
  NativeBalance,
  AccountInspectorConfig,
} from "stellar-qa-lab";

const clientConfig: RpcClientConfig = { serverUrl: "https://example.com" };
const client = new RpcClient(clientConfig);
const health: HealthInfo = await client.getHealth();

const monitorConfig: MonitorConfig = { pollIntervalMs: 1000 };
const monitor = new TransactionMonitor(client, monitorConfig);
const monitorFromFactory = createTransactionMonitor(clientConfig);

const healthConfig: HealthCheckerConfig = { timeoutMs: 5000 };
const checker = new HealthChecker(client, healthConfig);
const checkerFromFactory = createHealthChecker(clientConfig);
const healthResult: HealthCheckResult = await checker.checkHealth();
const ledgerRange = await checker.getLedgerRange();

const accountInspectorConfig: AccountInspectorConfig = {};
const inspector = new AccountInspector(client, accountInspectorConfig);
const inspectorFromFactory = createAccountInspector(clientConfig);

const status: TransactionStatus = TransactionStatus.SUCCESS;
const result: TransactionLookupResult = {
  status: TransactionStatus.SUCCESS,
  txHash: "abc",
  ledger: 1,
  createdAt: 123,
  applicationOrder: 1,
};
const outcome: TransactionOutcome = { status: TransactionStatus.SUCCESS };

const nativeBalance: NativeBalance = { stroops: "1", xlm: "0.0000001", ledger: 1 };
const accountResult: AccountInspectionResult = {
  status: AccountStatus.EXISTS,
  publicKey: "G...",
  sequenceNumber: "1",
  nativeBalance,
  retrievedAtLedger: 1,
};
const exists = accountExists(accountResult);
const missing = accountNotFound(accountResult);

try {
  await client.getTransaction("hash");
} catch (e) {
  if (e instanceof RpcConnectionError) { }
  else if (e instanceof RpcRequestError) { }
  else if (e instanceof RpcError) { }
  else if (e instanceof MonitorTimeoutError) { }
  else if (e instanceof MonitorMaxAttemptsError) { }
  else if (e instanceof HealthCheckTimeoutError) { }
}

console.log(
  status,
  result,
  outcome,
  health,
  monitor,
  monitorFromFactory,
  checker,
  checkerFromFactory,
  healthResult,
  ledgerRange,
  inspector,
  inspectorFromFactory,
  exists,
  missing,
  isPending(result),
  isSuccessful(result),
  isFailed(result),
  isNotFound(result),
  isTerminal(result),
  getOutcome(result)
);
`;
    await fs.writeFile(path.join(consumerDir, "test-import.ts"), testFile);

    const result = execSync("npx tsc --noEmit", {
      cwd: consumerDir,
      encoding: "utf-8",
    });

    expect(result.trim()).toBe("");
  });

  it("internal implementation helpers are NOT exposed through root entry point", async () => {
    const testFile = `
import * as mod from "stellar-qa-lab";

// Check that internal helpers are not exported
const internalExports = [
  "mapTransactionResponse",
  "mapHealthResponse",
  "withErrorHandling",
  "validateConfig",
  "delay",
  "isNetworkError",
  "isNotFoundError",
  "isBadResponseError",
  "isBadRequestError",
  "DEFAULT_CONFIG",
];

for (const name of internalExports) {
  if (name in mod) {
    console.error("FAIL: Internal export found:", name);
    process.exit(1);
  }
}

console.log("No internal exports exposed!");
`;

    await fs.writeFile(path.join(consumerDir, "test-internal.mjs"), testFile);

    const result = execSync("node test-internal.mjs", {
      cwd: consumerDir,
      encoding: "utf-8",
    });

    expect(result).toContain("No internal exports exposed!");
  });

  it("package.json exports field points to valid entry points", async () => {
    const extractDir = path.join(tempDir, "extracted2");
    await fs.mkdir(extractDir, { recursive: true });

    execSync(`tar -xzf "${packagePath}" -C "${extractDir}"`, { stdio: "ignore" });

    const packageDir = path.join(extractDir, "package");
    const pkgJson = JSON.parse(await fs.readFile(path.join(packageDir, "package.json"), "utf-8"));

    expect(pkgJson.main).toBe("dist/index.js");
    expect(pkgJson.types).toBe("dist/index.d.ts");
    expect(pkgJson.exports).toBeDefined();
    expect(pkgJson.exports["."]).toBeDefined();
    expect(pkgJson.exports["."].import).toBe("./dist/index.js");
    expect(pkgJson.exports["."].types).toBe("./dist/index.d.ts");
  });

  it("declaration files are valid TypeScript (verified by project typecheck)", () => {
    // The project's typecheck script validates all declaration files.
    // This test confirms the script runs successfully.
    // Run separately in the original project context where peer deps are available.
    execSync("npm run typecheck", {
      cwd: PROJECT_ROOT,
      stdio: "ignore",
    });
  });
});