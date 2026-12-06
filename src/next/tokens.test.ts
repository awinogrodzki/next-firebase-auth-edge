import {UnsecuredJWT} from 'jose';
import {NextApiRequest} from 'next';
import {RequestCookies} from 'next/dist/server/web/spec-extension/cookies';
import {AuthError, AuthErrorCode} from '../auth/error.js';
import {getFirebaseAuth} from '../auth/index.js';
import {SingleCookieBuilder} from './cookies/builder/SingleCookieBuilder.js';
import {
  getApiRequestTokens,
  getTokens,
  getTokensFromObject,
  GetTokensOptions
} from './tokens.js';

jest.mock('../auth/index.js', () => ({
  ...jest.requireActual('../auth/index.js'),
  getFirebaseAuth: jest.fn()
}));

const verifyIdToken = jest.fn();

beforeEach(() => {
  verifyIdToken.mockReset();
  (getFirebaseAuth as jest.Mock).mockReset();
  (getFirebaseAuth as jest.Mock).mockReturnValue({verifyIdToken});
});

const options: GetTokensOptions = {
  apiKey: 'api-key',
  cookieName: 'TestCookie',
  cookieSignatureKeys: ['secret']
};

function createIdToken(expiresAt?: number) {
  const jwt = new UnsecuredJWT({
    user_id: 'user-id',
    sub: 'user-id',
    aud: 'project-id',
    iss: 'https://securetoken.google.com/project-id'
  }).setIssuedAt();

  if (typeof expiresAt === 'number') {
    jwt.setExpirationTime(expiresAt);
  }

  return jwt.encode();
}

async function createCookies(idToken: string) {
  const builder = new SingleCookieBuilder(
    options.cookieName,
    options.cookieSignatureKeys
  );
  const [cookie] = await builder.buildCookies({
    idToken,
    refreshToken: 'refresh-token',
    customToken: 'custom-token',
    metadata: {}
  });

  return {[cookie.name]: cookie.value};
}

function toRequestCookies(cookies: Record<string, string>) {
  const headers = new Headers();

  headers.set(
    'Cookie',
    Object.entries(cookies)
      .map(([name, value]) => `${name}=${value}`)
      .join(';')
  );

  return new RequestCookies(headers);
}

const nowInSeconds = () => Math.floor(Date.now() / 1000);

describe('tokens', () => {
  describe.each([
    [
      'getTokens',
      (
        cookies: Record<string, string>,
        extraOptions: Partial<GetTokensOptions> = {}
      ) => getTokens(toRequestCookies(cookies), {...options, ...extraOptions})
    ],
    [
      'getApiRequestTokens',
      (
        cookies: Record<string, string>,
        extraOptions: Partial<GetTokensOptions> = {}
      ) =>
        getApiRequestTokens({cookies} as unknown as NextApiRequest, {
          ...options,
          ...extraOptions
        })
    ],
    [
      'getTokensFromObject',
      (
        cookies: Record<string, string>,
        extraOptions: Partial<GetTokensOptions> = {}
      ) => getTokensFromObject(cookies, {...options, ...extraOptions})
    ]
  ])('%s', (_name, extractTokens) => {
    it('returns tokens if ID token has not expired', async () => {
      const idToken = createIdToken(nowInSeconds() + 3600);
      const cookies = await createCookies(idToken);

      const result = await extractTokens(cookies);

      expect(result).toEqual(
        expect.objectContaining({
          token: idToken,
          customToken: 'custom-token',
          metadata: {}
        })
      );
      expect(result?.decodedToken.uid).toEqual('user-id');
    });

    it('returns null if ID token has expired', async () => {
      const idToken = createIdToken(nowInSeconds() - 60);
      const cookies = await createCookies(idToken);

      const result = await extractTokens(cookies);

      expect(result).toBeNull();
    });

    it('returns null if ID token does not have expiration time', async () => {
      const idToken = createIdToken();
      const cookies = await createCookies(idToken);

      const result = await extractTokens(cookies);

      expect(result).toBeNull();
    });

    it('returns null if there are no auth cookies', async () => {
      const result = await extractTokens({});

      expect(result).toBeNull();
    });

    it('does not verify ID token by default', async () => {
      const idToken = createIdToken(nowInSeconds() + 3600);
      const cookies = await createCookies(idToken);

      await extractTokens(cookies);

      expect(getFirebaseAuth).not.toHaveBeenCalled();
      expect(verifyIdToken).not.toHaveBeenCalled();
    });

    describe('with checkRevoked option', () => {
      const credentialOptions: Partial<GetTokensOptions> = {
        checkRevoked: true,
        serviceAccount: {
          projectId: 'project-id',
          clientEmail: 'client-email',
          privateKey: 'private-key'
        },
        tenantId: 'tenant-id'
      };

      it('returns tokens with verified decoded token', async () => {
        const idToken = createIdToken(nowInSeconds() + 3600);
        const cookies = await createCookies(idToken);
        const decodedToken = {uid: 'user-id', sub: 'user-id', verified: true};
        verifyIdToken.mockResolvedValue(decodedToken);

        const result = await extractTokens(cookies, credentialOptions);

        expect(getFirebaseAuth).toHaveBeenCalledWith({
          credential: undefined,
          serviceAccount: credentialOptions.serviceAccount,
          apiKey: options.apiKey,
          tenantId: 'tenant-id'
        });
        expect(verifyIdToken).toHaveBeenCalledWith(idToken, {
          checkRevoked: true
        });
        expect(result).toEqual({
          token: idToken,
          decodedToken,
          customToken: 'custom-token',
          metadata: {}
        });
      });

      it.each([
        AuthErrorCode.TOKEN_REVOKED,
        AuthErrorCode.USER_DISABLED,
        AuthErrorCode.USER_NOT_FOUND,
        AuthErrorCode.TOKEN_EXPIRED,
        AuthErrorCode.INVALID_SIGNATURE,
        AuthErrorCode.INVALID_ARGUMENT,
        AuthErrorCode.NO_KID_IN_HEADER,
        AuthErrorCode.NO_MATCHING_KID,
        AuthErrorCode.MISMATCHING_TENANT_ID
      ])('returns null if verification fails with %s', async (code) => {
        const idToken = createIdToken(nowInSeconds() + 3600);
        const cookies = await createCookies(idToken);
        verifyIdToken.mockRejectedValue(new AuthError(code));

        const result = await extractTokens(cookies, credentialOptions);

        expect(result).toBeNull();
      });

      it('rethrows unexpected errors', async () => {
        const idToken = createIdToken(nowInSeconds() + 3600);
        const cookies = await createCookies(idToken);
        const error = new AuthError(AuthErrorCode.INTERNAL_ERROR);
        verifyIdToken.mockRejectedValue(error);

        await expect(extractTokens(cookies, credentialOptions)).rejects.toBe(
          error
        );
      });

      it('does not verify expired ID token', async () => {
        const idToken = createIdToken(nowInSeconds() - 60);
        const cookies = await createCookies(idToken);

        const result = await extractTokens(cookies, credentialOptions);

        expect(result).toBeNull();
        expect(verifyIdToken).not.toHaveBeenCalled();
      });

      it('returns null if there are no auth cookies', async () => {
        const result = await extractTokens({}, credentialOptions);

        expect(result).toBeNull();
        expect(verifyIdToken).not.toHaveBeenCalled();
      });
    });
  });
});
