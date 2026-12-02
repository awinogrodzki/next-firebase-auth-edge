import {decodeJwt} from 'jose';
import type {Credential, FirebaseAccessToken} from './credential.js';
import {AuthError, AuthErrorCode} from './error.js';
import {createAnonymousAccount, getFirebaseAuth} from './index.js';
import {createEmulatorToken} from './jwt/crypto-signer.js';

const mockVerifyJWT = jest.fn();

// Tests that don't configure `mockVerifyJWT` use the real ID token verifier
jest.mock('./token-verifier.js', () => {
  const actual = jest.requireActual('./token-verifier.js');

  return {
    ...actual,
    createIdTokenVerifier: (...args: unknown[]) => {
      const verifier = actual.createIdTokenVerifier(...args);

      return {
        verifyJWT: (...verifyArgs: unknown[]) =>
          mockVerifyJWT.getMockImplementation()
            ? mockVerifyJWT(...verifyArgs)
            : verifier.verifyJWT(...verifyArgs)
      };
    }
  };
});

const SERVICE_ACCOUNT_EMAIL =
  'workload-identity@test-project.iam.gserviceaccount.com';
const ACCESS_TOKEN = 'CUSTOM_CREDENTIAL_ACCESS_TOKEN';
const SIGN_BLOB_URL = `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${SERVICE_ACCOUNT_EMAIL}:signBlob`;

class CustomCredential implements Credential {
  public getProjectId(): Promise<string> {
    return Promise.resolve('test-project');
  }

  public getServiceAccountEmail(): Promise<string | null> {
    return Promise.resolve(SERVICE_ACCOUNT_EMAIL);
  }

  public getAccessToken(): Promise<FirebaseAccessToken> {
    return Promise.resolve({
      accessToken: ACCESS_TOKEN,
      expirationTime: Date.now() + 60 * 60 * 1000
    });
  }
}

describe('getFirebaseAuth', () => {
  const actualFetch = global.fetch;
  let fetchMock: jest.Mock;

  beforeEach(() => {
    fetchMock = jest.fn(
      async () => new Response(JSON.stringify({signedBlob: 'MOCK_SIGNATURE'}))
    );
    global.fetch = fetchMock as typeof fetch;
  });

  afterEach(() => {
    global.fetch = actualFetch;
  });

  it('signs custom tokens remotely with a provided custom credential', async () => {
    const {createCustomToken} = getFirebaseAuth({
      credential: new CustomCredential(),
      serviceAccountId: SERVICE_ACCOUNT_EMAIL,
      apiKey: 'API_KEY'
    });

    const customToken = await createCustomToken('test-uid');

    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0];

    expect(url).toBe(SIGN_BLOB_URL);
    expect(init.headers.Authorization).toBe(`Bearer ${ACCESS_TOKEN}`);

    const payload = decodeJwt(customToken);

    expect(payload.uid).toBe('test-uid');
    expect(payload.iss).toBe(SERVICE_ACCOUNT_EMAIL);
    expect(payload.sub).toBe(SERVICE_ACCOUNT_EMAIL);
  });

  it('resolves the signing service account from the credential when serviceAccountId is not provided', async () => {
    const {createCustomToken} = getFirebaseAuth({
      credential: new CustomCredential(),
      apiKey: 'API_KEY'
    });

    const customToken = await createCustomToken('test-uid');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(SIGN_BLOB_URL);

    const payload = decodeJwt(customToken);

    expect(payload.iss).toBe(SERVICE_ACCOUNT_EMAIL);
  });

  it('prefers the provided credential over the service account', async () => {
    const getAccessToken = jest.spyOn(
      CustomCredential.prototype,
      'getAccessToken'
    );
    const {createCustomToken} = getFirebaseAuth({
      credential: new CustomCredential(),
      serviceAccount: {
        projectId: 'test-project',
        clientEmail: 'service-account@test-project.iam.gserviceaccount.com',
        privateKey: 'INVALID_PRIVATE_KEY'
      },
      apiKey: 'API_KEY'
    });

    await createCustomToken('test-uid');

    expect(getAccessToken).toHaveBeenCalled();
    expect(fetchMock.mock.calls[0][0]).toBe(SIGN_BLOB_URL);
  });
});

describe('createAnonymousAccount', () => {
  const actualFetch = global.fetch;
  const actualEmulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  let fetchMock: jest.Mock;

  beforeEach(() => {
    fetchMock = jest.fn(
      async () =>
        new Response(
          JSON.stringify({
            idToken: 'ID_TOKEN',
            refreshToken: 'REFRESH_TOKEN',
            localId: 'LOCAL_ID'
          })
        )
    );
    global.fetch = fetchMock as typeof fetch;
    delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
  });

  afterEach(() => {
    global.fetch = actualFetch;

    if (actualEmulatorHost === undefined) {
      delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
    } else {
      process.env.FIREBASE_AUTH_EMULATOR_HOST = actualEmulatorHost;
    }
  });

  it('calls the production sign up endpoint when emulator is not configured', async () => {
    const tokens = await createAnonymousAccount('API_KEY');

    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=API_KEY'
    );
    expect(tokens).toEqual({
      idToken: 'ID_TOKEN',
      refreshToken: 'REFRESH_TOKEN',
      localId: 'LOCAL_ID'
    });
  });

  it('calls the emulator sign up endpoint when FIREBASE_AUTH_EMULATOR_HOST is set', async () => {
    process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';

    await createAnonymousAccount('API_KEY');

    expect(fetchMock.mock.calls[0][0]).toBe(
      'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=API_KEY'
    );
  });

  it('does not prepend protocol when FIREBASE_AUTH_EMULATOR_HOST already includes it', async () => {
    process.env.FIREBASE_AUTH_EMULATOR_HOST = 'http://localhost:9099';

    await createAnonymousAccount('API_KEY');

    expect(fetchMock.mock.calls[0][0]).toBe(
      'http://localhost:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=API_KEY'
    );
  });

  it('throws a descriptive error when sign up request fails', async () => {
    fetchMock.mockImplementation(
      async () =>
        new Response(
          JSON.stringify({error: {code: 400, message: 'API_KEY_INVALID'}}),
          {status: 400}
        )
    );

    await expect(createAnonymousAccount('API_KEY')).rejects.toThrow(
      'Problem creating an anonymous account'
    );
  });
});

describe('getCustomIdAndRefreshTokens', () => {
  const actualFetch = global.fetch;
  const AUTH_TIME = 1_700_000_000;
  let fetchMock: jest.Mock;
  let accountInfo: Record<string, unknown>;

  beforeEach(() => {
    accountInfo = {localId: 'test-uid'};
    mockVerifyJWT.mockReset();
    mockVerifyJWT.mockResolvedValue({
      uid: 'test-uid',
      sub: 'test-uid',
      auth_time: AUTH_TIME,
      email_verified: true,
      firebase: {sign_in_provider: 'password', identities: {}}
    });

    fetchMock = jest.fn(async (url: string) => {
      if (url.includes('/accounts:lookup')) {
        return new Response(JSON.stringify({users: [accountInfo]}));
      }

      if (url.includes(':signBlob')) {
        return new Response(JSON.stringify({signedBlob: 'MOCK_SIGNATURE'}));
      }

      if (url.includes('signInWithCustomToken')) {
        return new Response(
          JSON.stringify({
            idToken: 'NEW_ID_TOKEN',
            refreshToken: 'NEW_REFRESH_TOKEN'
          })
        );
      }

      throw new Error(`Unexpected request to ${url}`);
    });
    global.fetch = fetchMock as typeof fetch;
  });

  afterEach(() => {
    global.fetch = actualFetch;
  });

  function getAuth() {
    return getFirebaseAuth({
      credential: new CustomCredential(),
      serviceAccountId: SERVICE_ACCOUNT_EMAIL,
      apiKey: 'API_KEY'
    });
  }

  function requestedUrls() {
    return fetchMock.mock.calls.map(([url]) => url as string);
  }

  it('does not look up the user when checkRevoked is not set', async () => {
    const {getCustomIdAndRefreshTokens} = getAuth();

    const tokens = await getCustomIdAndRefreshTokens('ID_TOKEN');

    expect(tokens.idToken).toBe('NEW_ID_TOKEN');
    expect(tokens.refreshToken).toBe('NEW_REFRESH_TOKEN');
    expect(
      requestedUrls().some((url) => url.includes('/accounts:lookup'))
    ).toBe(false);
  });

  it('issues tokens when checkRevoked is true and the user is active', async () => {
    accountInfo.validSince = String(AUTH_TIME - 60);
    const {getCustomIdAndRefreshTokens} = getAuth();

    const tokens = await getCustomIdAndRefreshTokens('ID_TOKEN', {
      checkRevoked: true
    });

    expect(tokens.idToken).toBe('NEW_ID_TOKEN');
    expect(
      requestedUrls().some((url) => url.includes('/accounts:lookup'))
    ).toBe(true);
  });

  it.each([
    [
      'tokens were invalidated after sign-in',
      () => {
        accountInfo.validSince = String(AUTH_TIME + 60);
      },
      AuthErrorCode.TOKEN_REVOKED
    ],
    [
      'the user is disabled',
      () => {
        accountInfo.disabled = true;
      },
      AuthErrorCode.USER_DISABLED
    ]
  ])(
    'rejects with checkRevoked when %s',
    async (_description, setup, expectedCode) => {
      setup();
      const {getCustomIdAndRefreshTokens} = getAuth();

      const promise = getCustomIdAndRefreshTokens('ID_TOKEN', {
        checkRevoked: true
      });

      await expect(promise).rejects.toBeInstanceOf(AuthError);
      await expect(promise).rejects.toMatchObject({code: expectedCode});
      expect(
        requestedUrls().some(
          (url) =>
            url.includes(':signBlob') || url.includes('signInWithCustomToken')
        )
      ).toBe(false);
    }
  );
});

describe('getIdAndRefreshTokensFromRefreshToken', () => {
  const actualFetch = global.fetch;
  const actualEmulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  let fetchMock: jest.Mock;

  const createIdToken = (uid: string, tenant?: string) => {
    const now = Math.floor(Date.now() / 1000);

    return createEmulatorToken({
      iss: 'https://securetoken.google.com/test-project',
      aud: 'test-project',
      sub: uid,
      iat: now,
      exp: now + 3600,
      auth_time: now,
      firebase: {
        sign_in_provider: 'password',
        identities: {},
        ...(tenant ? {tenant} : {})
      }
    });
  };

  const mockRefreshResponse = (idToken: string) => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id_token: idToken,
          refresh_token: 'NEW_REFRESH_TOKEN'
        })
      )
    );
  };

  beforeEach(() => {
    jest.restoreAllMocks();
    mockVerifyJWT.mockReset();
    process.env.FIREBASE_AUTH_EMULATOR_HOST = 'localhost:9099';
    fetchMock = jest.fn();
    global.fetch = fetchMock as typeof fetch;
  });

  afterEach(() => {
    global.fetch = actualFetch;

    if (actualEmulatorHost === undefined) {
      delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
    } else {
      process.env.FIREBASE_AUTH_EMULATOR_HOST = actualEmulatorHost;
    }
  });

  it('exchanges the refresh token without signing a custom token', async () => {
    const getAccessToken = jest.spyOn(
      CustomCredential.prototype,
      'getAccessToken'
    );
    const refreshedIdToken = createIdToken('test-uid');
    mockRefreshResponse(refreshedIdToken);

    const {getIdAndRefreshTokensFromRefreshToken} = getFirebaseAuth({
      credential: new CustomCredential(),
      apiKey: 'API_KEY'
    });

    const tokens = await getIdAndRefreshTokensFromRefreshToken(
      createIdToken('test-uid'),
      'CLIENT/REFRESH+TOKEN'
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0];

    expect(url).toBe(
      'http://localhost:9099/securetoken.googleapis.com/v1/token?key=API_KEY'
    );
    expect(init.body).toBe(
      `grant_type=refresh_token&refresh_token=${encodeURIComponent(
        'CLIENT/REFRESH+TOKEN'
      )}`
    );
    expect(getAccessToken).not.toHaveBeenCalled();
    expect(tokens.idToken).toBe(refreshedIdToken);
    expect(tokens.refreshToken).toBe('NEW_REFRESH_TOKEN');
    expect(tokens.decodedIdToken.uid).toBe('test-uid');
    expect(tokens.customToken).toBeUndefined();
  });

  it('rejects a refresh token that belongs to a different user', async () => {
    mockRefreshResponse(createIdToken('other-uid'));

    const {getIdAndRefreshTokensFromRefreshToken} = getFirebaseAuth({
      credential: new CustomCredential(),
      apiKey: 'API_KEY'
    });

    await expect(
      getIdAndRefreshTokensFromRefreshToken(
        createIdToken('test-uid'),
        'CLIENT_REFRESH_TOKEN'
      )
    ).rejects.toMatchObject({code: AuthErrorCode.INVALID_CREDENTIAL});
  });

  it('rejects a refresh token that belongs to a different tenant', async () => {
    mockRefreshResponse(createIdToken('test-uid', 'tenant-b'));

    const {getIdAndRefreshTokensFromRefreshToken} = getFirebaseAuth({
      credential: new CustomCredential(),
      apiKey: 'API_KEY'
    });

    await expect(
      getIdAndRefreshTokensFromRefreshToken(
        createIdToken('test-uid', 'tenant-a'),
        'CLIENT_REFRESH_TOKEN'
      )
    ).rejects.toMatchObject({code: AuthErrorCode.INVALID_CREDENTIAL});
  });

  it('does not exchange the refresh token if the ID token is invalid', async () => {
    const {getIdAndRefreshTokensFromRefreshToken} = getFirebaseAuth({
      credential: new CustomCredential(),
      apiKey: 'API_KEY'
    });

    const invalidIdToken = createEmulatorToken({
      iss: 'https://securetoken.google.com/other-project',
      sub: 'test-uid'
    });

    await expect(
      getIdAndRefreshTokensFromRefreshToken(
        invalidIdToken,
        'CLIENT_REFRESH_TOKEN'
      )
    ).rejects.toMatchObject({code: AuthErrorCode.INVALID_ARGUMENT});
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
