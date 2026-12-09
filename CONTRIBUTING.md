# Contributing to Stellar QA Lab

Thank you for your interest in contributing to Stellar QA Lab! This document outlines the expectations and processes for contributors.

## Development Prerequisites

- **Node.js** ≥ 22.12.0 for development and tests (required by Vitest 5)
- **Runtime compatibility:** the published package supports Node.js ≥ 20.0.0 (see `engines` in `package.json`)
- **npm** ≥ 10.0.0 (bundled with Node.js)
- **Git** for version control
- A code editor with TypeScript support (VS Code recommended)

## Local Setup

1. **Fork the repository on GitHub and clone your fork**
   ```bash
   git clone <your-fork-url>
   cd stellar-qa-lab
   ```

2. **Install dependencies**
   ```bash
   npm ci
   ```

3. **Verify the setup**
   ```bash
   npm run typecheck
   npm run test
   npm run test:package
   npm run build
   ```

All commands should pass without errors. `npm run test:package` builds, packs, and installs the package into a temporary consumer project, so it requires npm registry access.

## Branch and Pull Request Expectations

### Branch Naming

Use descriptive, lowercase branch names with hyphens:
- `fix/transaction-status-mapping`
- `feat/rpc-connectivity-check`
- `docs/readme-installation`
- `test/account-inspection-unit-tests`

### Commit Messages

Follow conventional commit format:
```
<type>(<scope>): <short description>

[optional body]

[optional footer]
```

Types: `feat`, `fix`, `docs`, `test`, `refactor`, `chore`, `build`, `ci`

Example:
```
fix(rpc): handle connection timeout in health check

The health check now distinguishes between connection timeout
and RPC method errors, returning `RpcConnectionError` or
`HealthCheckTimeoutError` as appropriate.

Closes #42
```

### Pull Requests

- **One logical change per PR** — Keep PRs focused and reviewable
- **Link related issues** — Reference issue numbers in the PR description
- **Pass all checks** — Type-checking, unit tests, package verification, and the build must pass
- **Update documentation** — If the change affects public APIs, update relevant docs
- **Add tests** — New functionality requires unit tests; bug fixes require regression tests

### Review Process

1. Automated checks run on every PR (type-check, unit tests, build, and package verification)
2. Maintainers review code for correctness, style, and alignment with project scope
3. Address review feedback with additional commits (do not force-push)
4. PR is merged via squash-and-merge when approved

## Testing Requirements

### Unit Tests (Required)

- All new public functions and classes must have unit tests
- Test normal, boundary, invalid-input, and failure cases
- Use controlled fakes/stubs at external boundaries (RPC, network)
- Do not use mocks to claim real network integration works
- Place tests alongside source files as `*.test.ts`

Run the unit suite with:

```bash
npm run test
```

This suite does not require network access and does not include package-distribution verification or live integration tests.

### Package Verification

The package must remain consumable from its published entry point. Run:

```bash
npm run test:package
```

This command builds the package, packs it, installs the tarball into a temporary consumer project, and verifies the root entry point, exported values, type declarations, and package metadata. It requires npm registry access and leaves no generated tarball in the repository root.

### Integration Tests (Opt-in)

- Exercise real Stellar RPC behaviour only when explicitly configured
- Use public Testnet endpoints or clearly configured endpoints
- Skip safely when required environment variables are absent
- Never hardcode credentials
- Use bounded timeouts and clear failure messages
- Place tests in `tests/integration/`

### Running Tests

```bash
# Unit tests (no network access)
npm run test

# Package distribution verification (builds, packs, and installs the package)
npm run test:package

# Live integration tests (requires network access)
npm run test:integration
```

Integration tests use `STELLAR_RPC_URL`, defaulting to `https://soroban-testnet.stellar.org`. Set `STELLAR_TEST_ACCOUNT` to a known existing account public key (`G...`) to enable the existing-account inspection test; otherwise that test is skipped. Integration tests are read-only and do not require secret keys, seed phrases, or signing credentials. They are not part of normal CI.

## Code Quality Expectations

### TypeScript

- Strict mode is enabled — no `any` unless unavoidable (document and constrain)
- Explicit return types for public APIs
- Prefer `type` over `interface` for unions and mapped types
- Use JSDoc for exported public APIs

### Style and Conventions

- Follow the existing source style: 2-space indentation, semicolons, and double quotes
- Keep functions small and focused
- Prefer composition over inheritance
- Avoid side effects in pure functions
- Use descriptive names: `getTransactionStatus` not `getStatus`

### Error Handling

- Use typed errors for expected library-level failure cases
- Preserve useful underlying error context
- Distinguish transaction outcome (`SUCCESS`/`FAILED`) from lookup, timeout, and infrastructure errors
- Document timeout, retry, polling, and network behaviour

### Dependencies

- Do not add dependencies without approval
- Prefer built-in Node.js functionality and existing dependencies
- Explain why a dependency is needed, alternatives considered, maintenance health, licence, and impact

## Issue Reporting

### Before Opening an Issue

1. Search existing issues to avoid duplicates, if the repository is public
2. Verify the issue exists in the latest `main` branch
3. Use the repository's discussion space for usage questions, if one is enabled

### Bug Reports

Include:
- Clear, minimal reproduction steps
- Expected vs. actual behaviour
- Environment (Node.js version, OS, package version)
- Relevant logs or error messages
- Minimal code sample if applicable

### Feature Requests

Include:
- Problem statement and use case
- Why this belongs in Stellar QA Lab (vs. SDK or other tools)
- Proposed API or behaviour sketch
- Willingness to implement or sponsor the work

### Security Issues

**Do not open public issues for security vulnerabilities.** See [SECURITY.md](./SECURITY.md) for responsible disclosure.

## Project Scope Reminder

Stellar QA Lab complements the official Stellar SDK. It must not:
- Store, request, log, or manage secret keys, seed phrases, or private credentials
- Sign or submit transactions
- Hold user funds or provide wallet functionality
- Introduce a token, payment product, hosted service, or unrelated application
- Reimplement functionality already provided reliably by the Stellar SDK

If your contribution touches on these boundaries, open a discussion first.

## Questions?

Use the repository's issue tracker or discussion space, if available, for general questions and implementation-specific questions.
