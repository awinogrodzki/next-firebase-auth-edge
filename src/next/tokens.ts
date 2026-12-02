import type {CookieSerializeOptions} from 'cookie';
import {decodeJwt, JWTPayload} from 'jose';
import {NextApiRequest} from 'next';
import type {ReadonlyRequestCookies} from 'next/dist/server/web/spec-extension/adapters/request-cookies';
import type {RequestCookies} from 'next/dist/server/web/spec-extension/cookies';
import {Credential, ServiceAccount} from '../auth/credential.js';
import {ParsedCookies} from '../auth/custom-token/index.js';
import {AuthError, AuthErrorCode, isInvalidTokenError} from '../auth/error.js';
import {getFirebaseAuth, Tokens} from '../auth/index.js';
import {mapJwtPayloadToDecodedIdToken} from '../auth/utils.js';
import {debug, enableDebugMode} from '../debug/index.js';
import {CookieParserFactory} from './cookies/parser/CookieParserFactory.js';
import {CookiesObject, GetCookiesTokensOptions} from './cookies/types.js';

export interface GetTokensOptions extends GetCookiesTokensOptions {
  cookieSerializeOptions?: CookieSerializeOptions;
  credential?: Credential;
  serviceAccount?: ServiceAccount;
  apiKey: string;
  debug?: boolean;
  enableTokenRefreshOnExpiredKidHeader?: boolean;
  tenantId?: string;
  /**
   * If `true`, the ID token is verified using `verifyIdToken` with
   * `checkRevoked: true` option. Returns `null` if the token is invalid,
   * the user has been disabled or deleted, or the user's refresh tokens have
   * been revoked. Requires a network request to Firebase. Defaults to `false`.
   */
  checkRevoked?: boolean;
}

export function validateOptions(options: GetTokensOptions) {
  if (!options.cookieSignatureKeys.length || !options.cookieSignatureKeys[0]) {
    throw new Error(
      `Expected cookieSignatureKeys to contain at least one signature key. Received: ${JSON.stringify(
        options.cookieSignatureKeys
      )}`
    );
  }
}

export function getRequestCookiesTokens<Metadata extends object>(
  cookies: RequestCookies | ReadonlyRequestCookies,
  options: GetCookiesTokensOptions
): Promise<ParsedCookies<Metadata>> {
  const parser = CookieParserFactory.fromRequestCookies<Metadata>(
    cookies,
    options
  );

  return parser.parseCookies();
}

function isIdTokenExpired(payload: JWTPayload, currentDate = new Date()) {
  if (typeof payload.exp !== 'number') {
    return true;
  }

  return Math.floor(currentDate.getTime() / 1000) >= payload.exp;
}

/**
 * Cookie signature guarantees that the tokens were issued by `authMiddleware`,
 * but it does not guarantee that the ID token is still valid. Expired ID token
 * means that `authMiddleware` did not run (and refresh the credentials) for the
 * current request, so we treat such credentials as missing.
 */
function mapParsedCookiesToTokens<Metadata extends object>(
  tokens: ParsedCookies<Metadata>
): Tokens<Metadata> | null {
  const payload = decodeJwt(tokens.idToken);

  if (isIdTokenExpired(payload)) {
    debug(
      'ID token extracted from cookies has expired. Make sure `authMiddleware` runs for this request to refresh the credentials',
      {
        exp: payload.exp
      }
    );
    return null;
  }

  return {
    token: tokens.idToken,
    decodedToken: mapJwtPayloadToDecodedIdToken(payload),
    customToken: tokens.customToken,
    metadata: tokens.metadata
  };
}

const INVALID_ID_TOKEN_ERROR_CODES: AuthErrorCode[] = [
  AuthErrorCode.TOKEN_REVOKED,
  AuthErrorCode.USER_DISABLED,
  AuthErrorCode.USER_NOT_FOUND,
  AuthErrorCode.TOKEN_EXPIRED,
  AuthErrorCode.INVALID_SIGNATURE,
  AuthErrorCode.INVALID_ARGUMENT,
  AuthErrorCode.NO_KID_IN_HEADER,
  AuthErrorCode.NO_MATCHING_KID,
  AuthErrorCode.MISMATCHING_TENANT_ID
];

function isInvalidIdTokenError(error: unknown): error is AuthError {
  return (
    error instanceof AuthError &&
    INVALID_ID_TOKEN_ERROR_CODES.includes(error.code)
  );
}

async function verifyTokens<Metadata extends object>(
  tokens: Tokens<Metadata>,
  options: GetTokensOptions
): Promise<Tokens<Metadata> | null> {
  const {verifyIdToken} = getFirebaseAuth({
    credential: options.credential,
    serviceAccount: options.serviceAccount,
    apiKey: options.apiKey,
    tenantId: options.tenantId
  });

  try {
    const decodedToken = await verifyIdToken(tokens.token, {
      checkRevoked: true
    });

    return {...tokens, decodedToken};
  } catch (error: unknown) {
    if (isInvalidIdTokenError(error)) {
      debug('ID token extracted from cookies failed verification', {
        code: error.code
      });
      return null;
    }

    throw error;
  }
}

async function getTokensFromParsedCookies<Metadata extends object>(
  parsedCookies: ParsedCookies<Metadata>,
  options: GetTokensOptions
): Promise<Tokens<Metadata> | null> {
  const tokens = mapParsedCookiesToTokens(parsedCookies);

  if (!tokens || !options.checkRevoked) {
    return tokens;
  }

  return verifyTokens(tokens, options);
}

export async function getTokens<Metadata extends object>(
  cookies: RequestCookies | ReadonlyRequestCookies,
  options: GetTokensOptions
): Promise<Tokens<Metadata> | null> {
  const now = Date.now();

  if (options.debug) {
    enableDebugMode();
  }

  validateOptions(options);

  try {
    const tokens = await getRequestCookiesTokens<Metadata>(cookies, options);
    debug('getTokens: Tokens successfully extracted from cookies');

    return await getTokensFromParsedCookies(tokens, options);
  } catch (error: unknown) {
    if (isInvalidTokenError(error)) {
      debug(
        `Token is missing or has incorrect formatting. This is expected and usually means that user has not yet logged in`,
        {
          reason: error.reason
        }
      );
      return null;
    }

    throw error;
  } finally {
    debug(`getTokens: took ${(Date.now() - now) / 1000}ms`);
  }
}

export function getCookiesTokens<Metadata extends object>(
  cookies: CookiesObject,
  options: GetCookiesTokensOptions
): Promise<ParsedCookies<Metadata>> {
  const parser = CookieParserFactory.fromObject<Metadata>(cookies, options);

  return parser.parseCookies();
}

export async function getApiRequestTokens<Metadata extends object>(
  request: NextApiRequest,
  options: GetTokensOptions
): Promise<Tokens<Metadata> | null> {
  try {
    const tokens = await getCookiesTokens<Metadata>(request.cookies, options);

    return await getTokensFromParsedCookies(tokens, options);
  } catch (error: unknown) {
    if (isInvalidTokenError(error)) {
      return null;
    }

    throw error;
  }
}

/**
 * @deprecated
 * Use `getApiRequestTokens` instead
 */
export async function getTokensFromObject<Metadata extends object>(
  cookies: CookiesObject,
  options: GetTokensOptions
): Promise<Tokens<Metadata> | null> {
  try {
    const tokens = await getCookiesTokens<Metadata>(cookies, options);

    return await getTokensFromParsedCookies(tokens, options);
  } catch (error: unknown) {
    if (isInvalidTokenError(error)) {
      return null;
    }

    throw error;
  }
}
