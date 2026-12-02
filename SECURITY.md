# Security Policy

## Supported Versions

Security fixes are released for the latest published version of `next-firebase-auth-edge`. Fixes may also land on the `canary` release channel first.

| Version                 | Supported          |
| ----------------------- | ------------------ |
| Latest `1.x` release    | :white_check_mark: |
| Latest `canary` release | :white_check_mark: |
| Older releases          | :x:                |

If you are on an older version, please upgrade to the latest release before reporting an issue, and check whether it still reproduces.

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub issues, discussions or pull requests.**

Instead, report them privately using GitHub's private vulnerability reporting:

**[Report a vulnerability](https://github.com/awinogrodzki/next-firebase-auth-edge/security/advisories/new)**

You can also find this option under the repository's **Security** tab by clicking **Report a vulnerability**.

To help us triage the report quickly, please include as much of the following as you can:

- The affected version(s) of `next-firebase-auth-edge` (and Next.js / Node.js / runtime, if relevant)
- The affected API or configuration (for example `authMiddleware`, `redirectToLogin`, `getTokens`)
- A description of the issue and its potential impact
- Step-by-step instructions or a minimal proof of concept to reproduce it
- Any suggested mitigation or fix, if you have one

## Disclosure Process

1. We will acknowledge your report as soon as possible.
2. We will investigate, confirm the issue and determine affected versions.
3. We will prepare a fix and publish a new release.
4. Once a fix is available, we will publish a GitHub Security Advisory and credit you for the discovery, unless you prefer to remain anonymous.

Please give us a reasonable amount of time to address the issue before disclosing it publicly.
