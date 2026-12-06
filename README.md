<picture>
  <source media="(prefers-color-scheme: dark)" srcset="logo-white.svg">
  <source media="(prefers-color-scheme: light)" srcset="logo.svg">
  <img alt="next-firebase-auth-edge" src="logo.svg" width="320">
</picture>

---

**Firebase Authentication for Next.js, on the Edge and Node.js runtimes.** Built for the App Router, Server Components and Proxy (Middleware), with no dependency on `firebase-admin`.

[![npm version](https://img.shields.io/npm/v/next-firebase-auth-edge.svg)](https://www.npmjs.com/package/next-firebase-auth-edge)
[![npm canary](https://img.shields.io/npm/v/next-firebase-auth-edge/canary.svg?label=canary)](https://www.npmjs.com/package/next-firebase-auth-edge?activeTab=versions)
[![license](https://img.shields.io/npm/l/next-firebase-auth-edge.svg)](LICENSE)

[**Documentation**](https://next-firebase-auth-edge-docs.vercel.app) ·
[**Live demo**](https://next-firebase-auth-edge-starter.vercel.app) ·
[**Starter example**](examples/next-typescript-starter) ·
[**Step-by-step guide**](https://hackernoon.com/using-firebase-authentication-with-the-latest-nextjs-features) ·
[**Changelog**](CHANGELOG.md)

## Why next-firebase-auth-edge?

The official `firebase-admin` SDK relies on Node.js built-in modules such as `crypto`, which are not available in the [Next.js Edge Runtime](https://nextjs.org/docs/app/api-reference/edge).

`next-firebase-auth-edge` reimplements the parts of the Admin SDK needed for authentication on top of the [Web Crypto API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Crypto_API). It creates and verifies [Firebase ID tokens](https://firebase.google.com/docs/auth/admin/verify-id-tokens) and custom tokens, and keeps user sessions in signed cookies, in any runtime Next.js supports.

## Features

- **Built for modern Next.js**: works with the [App Router](https://nextjs.org/docs/app), [Server Components](https://nextjs.org/docs/app/building-your-application/rendering/server-components), [Server Actions](https://nextjs.org/docs/app/building-your-application/data-fetching/server-actions-and-mutations) and [Proxy](https://nextjs.org/docs/app/getting-started/proxy) (Middleware in Next.js 14–15), and supports [`getServerSideProps`](https://nextjs.org/docs/pages/building-your-application/data-fetching/get-server-side-props) and [API Routes](https://nextjs.org/docs/pages/building-your-application/routing/api-routes) for incremental adoption.
- **Minimal setup**: [`authMiddleware`](https://next-firebase-auth-edge-docs.vercel.app/docs/usage/middleware) provides the login, logout and token refresh endpoints for you. No custom API routes and no changes to `next.config.js`.
- **Zero client bundle size**: all token handling happens on the server.
- **Secure by default**: JWTs are validated with [jose](https://github.com/panva/jose), and session cookies are signed with rotating keys to protect against cryptanalysis attacks.
- **Flexible credentials**: authenticate with a service account key, [Workload Identity Federation](https://next-firebase-auth-edge-docs.vercel.app/docs/usage/workload-identity-federation), Google Cloud default credentials or, for login, [no service account at all](https://next-firebase-auth-edge-docs.vercel.app/docs/usage/middleware#login-without-service-account-credentials).
- **Batteries included**: [redirect helpers](https://next-firebase-auth-edge-docs.vercel.app/docs/usage/redirect-functions), [session metadata](https://next-firebase-auth-edge-docs.vercel.app/docs/usage/middleware#metadata), [App Check](https://next-firebase-auth-edge-docs.vercel.app/docs/app-check), multi-tenancy and full [Firebase Emulator](https://next-firebase-auth-edge-docs.vercel.app/docs/emulator) support.
- **Tree-shakeable**: ships ESM, CommonJS and browser builds.

## Compatibility

| Dependency | Supported versions |
| ---------- | ------------------ |
| Next.js    | 14, 15, 16         |
| React      | 18, 19             |
| Runtime    | Edge, Node.js      |
| Node.js    | 16 – 26            |
| npm        | 8 – 11             |

## Installation

```shell
npm install next-firebase-auth-edge
# or
yarn add next-firebase-auth-edge
# or
pnpm add next-firebase-auth-edge
```

To try the latest pre-release features, install from the `canary` channel:

```shell
npm install next-firebase-auth-edge@canary
```

## Quick start

**1. Add `authMiddleware` to `proxy.ts`** (`middleware.ts` in Next.js 14–15). It handles `/api/login` and `/api/logout`, and verifies and refreshes the session cookie on every matched request:

```tsx
import type {NextRequest} from 'next/server';
import {authMiddleware} from 'next-firebase-auth-edge';

export async function proxy(request: NextRequest) {
  return authMiddleware(request, {
    loginPath: '/api/login',
    logoutPath: '/api/logout',
    apiKey: process.env.FIREBASE_API_KEY!,
    cookieName: 'AuthToken',
    cookieSignatureKeys: [
      process.env.COOKIE_SECRET_CURRENT!,
      process.env.COOKIE_SECRET_PREVIOUS!
    ],
    cookieSerializeOptions: {
      path: '/',
      httpOnly: true,
      secure: true,
      sameSite: 'lax' as const,
      maxAge: 12 * 60 * 60 * 24 // 12 days
    },
    serviceAccount: {
      projectId: process.env.FIREBASE_PROJECT_ID!,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL!,
      privateKey: process.env.FIREBASE_PRIVATE_KEY!
    }
  });
}

export const config = {
  matcher: [
    '/api/login',
    '/api/logout',
    '/',
    '/((?!_next|favicon.ico|api|.*\\.).*)'
  ]
};
```

**2. Read the user in a Server Component** with `getTokens`:

```tsx
import {getTokens} from 'next-firebase-auth-edge';
import {cookies} from 'next/headers';

export default async function Page() {
  const tokens = await getTokens(await cookies(), {
    apiKey: process.env.FIREBASE_API_KEY!,
    cookieName: 'AuthToken',
    cookieSignatureKeys: [
      process.env.COOKIE_SECRET_CURRENT!,
      process.env.COOKIE_SECRET_PREVIOUS!
    ],
    serviceAccount: {
      projectId: process.env.FIREBASE_PROJECT_ID!,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL!,
      privateKey: process.env.FIREBASE_PRIVATE_KEY!
    }
  });

  return (
    <p>{tokens ? `Signed in as ${tokens.decodedToken.email}` : 'Signed out'}</p>
  );
}
```

**3. Sign in on the client** with the Firebase Web SDK and send the ID token to the login endpoint:

```tsx
const credential = await signInWithEmailAndPassword(auth, email, password);
const idToken = await credential.user.getIdToken();

await fetch('/api/login', {
  headers: {Authorization: `Bearer ${idToken}`}
});
```

See the [Getting Started guide](https://next-firebase-auth-edge-docs.vercel.app/docs/getting-started) for the complete setup, including the auth context, login page and logout.

## What's new

### 1.13 (canary)

Available now via `npm install next-firebase-auth-edge@canary`.

**Features**

- **Workload Identity Federation**: pass a custom `credential` instead of a service account key to sign tokens remotely through the IAM Credentials API. Useful when your organization blocks service account key creation, or when deploying to Vercel, AWS or Azure. [Learn more →](https://next-firebase-auth-edge-docs.vercel.app/docs/usage/workload-identity-federation)
- **Login without service account credentials**: send the client's Firebase refresh token in the `X-Firebase-Refresh-Token` header and the login endpoint creates the session from it, with no custom token signing. This lets you host outside Google Cloud without credentials. [Learn more →](https://next-firebase-auth-edge-docs.vercel.app/docs/usage/middleware#login-without-service-account-credentials)
- **`checkRevoked` in `getTokens`**: `getTokens`, `getApiRequestTokens` and `getTokensFromObject` accept `checkRevoked: true` to verify the token against Firebase and return `null` for revoked sessions and disabled or deleted users. Useful for routes outside the middleware `matcher`. [Learn more →](https://next-firebase-auth-edge-docs.vercel.app/docs/usage/server-components#verifying-the-token-with-checkrevoked)
- **`checkRevoked` on login and refresh**: `authMiddleware`'s `checkRevoked` option now also applies to `loginPath`, `refreshTokenPath` and the cookie refresh helpers. Login responds with `401` for revoked tokens and disabled or deleted users.
- **Node.js 26** support.

**Bug fixes**

- `getTokens` returns `null` when the ID token stored in the cookie has expired.
- `privatePaths` and `publicPaths` are matched against the decoded pathname, so paths with encoded characters match as expected.
- Fixed an `INVALID_SIGNATURE` error when using metadata together with multiple cookies mode.
- Anonymous sign-up uses the Auth Emulator when emulator mode is enabled.

See the [changelog](CHANGELOG.md) for the full list of changes.

### Recent highlights

- **Next.js 16** and **React 19** support, including the new `proxy.ts` convention.
- `enableTokenRefreshOnExpiredKidHeader` option, which refreshes user tokens when Google's public certificates rotate instead of throwing an error.
- [Metadata](https://next-firebase-auth-edge-docs.vercel.app/docs/usage/middleware#metadata): store custom data in the session cookie.
- `privatePaths` option for the [`redirectToLogin`](https://next-firebase-auth-edge-docs.vercel.app/docs/usage/redirect-functions#redirecttologin) helper.
- `removeServerCookies` for logging out from a Server Action.
- `experimental_createAnonymousUserIfUserNotFound` option to create an anonymous user when no user is signed in.
- Full [Firebase Emulator](https://next-firebase-auth-edge-docs.vercel.app/docs/emulator) support: run your app locally without creating a Firebase project.
- Optional custom tokens, enabled with [`enableCustomToken`](https://next-firebase-auth-edge-docs.vercel.app/docs/usage/middleware#custom-token).
- ESM, browser and Node.js builds for better tree-shaking.

## Examples

| Example                                                     | Description                                                                                                                                                                  |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [next-typescript-starter](examples/next-typescript-starter) | Full-featured starter covering most of the library's features. Deployed at [next-firebase-auth-edge-starter.vercel.app](https://next-firebase-auth-edge-starter.vercel.app). |
| [next-typescript-minimal](examples/next-typescript-minimal) | Minimal setup with just the essentials.                                                                                                                                      |

## Security

Please do not report security vulnerabilities through public GitHub issues. See the [security policy](SECURITY.md) for how to report them privately.

## License

[MIT](LICENSE) © Amadeusz Winogrodzki
