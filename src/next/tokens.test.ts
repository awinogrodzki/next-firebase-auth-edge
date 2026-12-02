import {UnsecuredJWT} from 'jose';
import {NextApiRequest} from 'next';
import {RequestCookies} from 'next/dist/server/web/spec-extension/cookies';
import {SingleCookieBuilder} from './cookies/builder/SingleCookieBuilder.js';
import {
  getApiRequestTokens,
  getTokens,
  getTokensFromObject,
  GetTokensOptions
} from './tokens.js';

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
      (cookies: Record<string, string>) =>
        getTokens(toRequestCookies(cookies), options)
    ],
    [
      'getApiRequestTokens',
      (cookies: Record<string, string>) =>
        getApiRequestTokens({cookies} as unknown as NextApiRequest, options)
    ],
    [
      'getTokensFromObject',
      (cookies: Record<string, string>) => getTokensFromObject(cookies, options)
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
  });
});
