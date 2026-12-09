# Security Policy

## Supported Versions

Stellar QA Lab is in early development (pre-1.0.0). Security updates will be provided for the latest release on the `main` branch. No long-term support branches exist at this time.

| Version | Supported          |
| ------- | ------------------ |
| 0.0.x   | :white_check_mark: |

## Reporting a Vulnerability

If you discover a security vulnerability in Stellar QA Lab, please report it responsibly.

### Reporting Channel

**Do not open a public GitHub issue for security vulnerabilities.**

Instead, report vulnerabilities through the project's GitHub Security Advisories feature:

1. Navigate to the repository's **Security** tab
2. Click **Report a vulnerability**
3. Fill in the details of your finding

This ensures the vulnerability is handled privately until a fix is available.

### What to Include

Please provide as much of the following as possible:

- A clear description of the vulnerability
- Steps to reproduce the issue
- Potential impact and attack scenarios
- Any proof-of-concept code (if safe to share)
- Suggested mitigation or fix (if you have one)

### What to Expect

- You will receive an acknowledgment within 7 days
- We will investigate and validate the report
- If confirmed, we will work on a fix and coordinate disclosure timing with you
- You will be credited in the security advisory (unless you prefer anonymity)

## Important Warning

**Never submit secret keys, seed phrases, private keys, API tokens, or any credentials in issues, pull requests, or security reports.**

Stellar QA Lab is designed to **never** store, request, log, or manage secret keys, seed phrases, or private credentials. If you encounter code that appears to handle secrets, treat it as a critical security issue and report it immediately through the channel above.

When reporting issues or contributing code:
- Use placeholder values (e.g., `GAAA...`, `SAAA...`) for account addresses and keys
- Redact any sensitive values from logs, screenshots, or code samples
- Never commit `.env` files or credential-containing files

## Security Design Principles

Stellar QA Lab follows these security principles:

1. **No secret handling** — The library does not accept, store, or process private keys
2. **Read-only network access** — All network operations are queries; no transaction signing or submission
3. **Input validation** — Public boundaries validate all user input
4. **Error hygiene** — Errors do not leak sensitive information from RPC responses
5. **Dependency minimisation** — Minimal dependency surface to reduce supply-chain risk
6. **No telemetry** — No usage data, analytics, or remote code execution

## Scope

This security policy covers the Stellar QA Lab npm package and its source repository. It does not cover:

- The Stellar network itself
- `@stellar/stellar-sdk` (report SDK issues to the Stellar Development Foundation)
- Third-party RPC providers or Horizon instances
- Applications built using Stellar QA Lab

## Contact

For security concerns that cannot be reported through GitHub Security Advisories, open a GitHub Discussion with the "security" label (without including sensitive details) to request an alternative contact method.