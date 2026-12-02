import type {NextRequest} from 'next/server';
import {NextResponse} from 'next/server';
import {
  REFRESH_TOKEN_HEADER_NAME,
  SetAuthCookiesOptions,
  appendAuthCookies,
  refreshCredentials,
  setAuthCookies
} from '../cookies/index.js';

// Suppress "Property 'headers' does not exist on type NextRequest/NextResponse" error
declare module 'next/server' {
  export interface NextRequest {
    headers: Headers;
  }

  export interface NextResponse {
    headers: Headers;
  }
}

const mockGetCustomIdAndRefreshTokens = jest.fn();
const mockGetIdAndRefreshTokensFromRefreshToken = jest.fn();

jest.mock('../../auth/index.js', () => ({
  getFirebaseAuth: () => ({
    handleTokenRefresh: () => ({
      idToken: 'TEST_ID_TOKEN',
      refreshToken: 'TEST_REFRESH_TOKEN',
      customToken: 'TEST_CUSTOM_TOKEN'
    }),
    getCustomIdAndRefreshTokens: mockGetCustomIdAndRefreshTokens,
    getIdAndRefreshTokensFromRefreshToken:
      mockGetIdAndRefreshTokensFromRefreshToken
  })
}));

const secret = 'very-secure-secret';
const jwt =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZF90b2tlbiI6Ik1PQ0tfSURfVE9LRU4iLCJjdXN0b21fdG9rZW4iOiJNT0NLX0NVU1RPTV9UT0tFTiIsInJlZnJlc2hfdG9rZW4iOiJNT0NLX1JFRlJFU0hfVE9LRU4ifQ.K5jwTcAlfffzuM2_WaKJ93QwgqeCpWjg7TMx1lulSO4';
const refreshedJwt =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZF90b2tlbiI6IlRFU1RfSURfVE9LRU4iLCJyZWZyZXNoX3Rva2VuIjoiVEVTVF9SRUZSRVNIX1RPS0VOIiwiY3VzdG9tX3Rva2VuIjoiVEVTVF9DVVNUT01fVE9LRU4ifQ.2tjn-__AKP3J7w9vIDuFDFkYmPzpuGpWvHvBFksMh5E';

const MOCK_OPTIONS: SetAuthCookiesOptions<never> = {
  cookieName: 'TestCookie',
  cookieSignatureKeys: [secret],
  cookieSerializeOptions: {maxAge: 123, path: '/test-path', sameSite: 'lax'},
  apiKey: 'API_KEY',
  authorizationHeaderName: 'Next-Authorization',
  enableCustomToken: true
};

describe('cookies', () => {
  let MOCK_REQUEST: jest.Mocked<NextRequest>;

  beforeEach(() => {
    const mockHeaders = new Headers();
    mockHeaders.set('Cookie', `TestCookie=${jwt}`);
    MOCK_REQUEST = {
      cookies: {
        has: (key: string) => {
          if (key === 'TestCookie') {
            return true;
          }

          return false;
        },
        get: jest.fn((key: string) => {
          if (key === 'TestCookie') {
            return {value: jwt};
          }

          return undefined;
        }),
        set: jest.fn(),
        delete: jest.fn()
      },
      headers: mockHeaders
    } as unknown as jest.Mocked<NextRequest>;
  });

  const customValue = {
    idToken: 'MOCK_ID_TOKEN',
    refreshToken: 'MOCK_REFRESH_TOKEN',
    customToken: 'MOCK_CUSTOM_TOKEN',
    metadata: {}
  };

  it('appends fresh cookie headers to the response', async () => {
    const MOCK_RESPONSE = {
      headers: {
        append: jest.fn()
      }
    } as unknown as jest.Mocked<NextResponse>;
    const result = await refreshCredentials(
      MOCK_REQUEST,
      MOCK_OPTIONS,
      () => MOCK_RESPONSE
    );

    expect(MOCK_REQUEST.cookies.set).toHaveBeenCalledWith(
      'TestCookie',
      refreshedJwt,
      {maxAge: 123, path: '/test-path', sameSite: 'lax'}
    );

    expect(MOCK_RESPONSE.headers.append).toHaveBeenCalledWith(
      'Set-Cookie',
      `TestCookie=${refreshedJwt}; Max-Age=123; Path=/test-path; SameSite=Lax`
    );

    expect(result).toBe(MOCK_RESPONSE);
  });

  it('appends fresh cookie headers without custom token to the response', async () => {
    const MOCK_RESPONSE = {
      headers: {
        append: jest.fn()
      }
    } as unknown as jest.Mocked<NextResponse>;
    const result = await refreshCredentials(
      MOCK_REQUEST,
      {...MOCK_OPTIONS, enableCustomToken: false},
      () => MOCK_RESPONSE
    );

    expect(MOCK_REQUEST.cookies.set).toHaveBeenCalledWith(
      'TestCookie',
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZF90b2tlbiI6IlRFU1RfSURfVE9LRU4iLCJyZWZyZXNoX3Rva2VuIjoiVEVTVF9SRUZSRVNIX1RPS0VOIn0.Na_3Et62K3bs5WcTnvh6sEW_pnoiFw022gKXDCkuW-s',
      {maxAge: 123, path: '/test-path', sameSite: 'lax'}
    );

    expect(MOCK_RESPONSE.headers.append).toHaveBeenCalledWith(
      'Set-Cookie',
      `TestCookie=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZF90b2tlbiI6IlRFU1RfSURfVE9LRU4iLCJyZWZyZXNoX3Rva2VuIjoiVEVTVF9SRUZSRVNIX1RPS0VOIn0.Na_3Et62K3bs5WcTnvh6sEW_pnoiFw022gKXDCkuW-s; Max-Age=123; Path=/test-path; SameSite=Lax`
    );

    expect(result).toBe(MOCK_RESPONSE);
  });

  it('accepts async response factory function', async () => {
    const MOCK_RESPONSE = {
      headers: {
        append: jest.fn()
      }
    } as unknown as jest.Mocked<NextResponse>;
    const result = await refreshCredentials(MOCK_REQUEST, MOCK_OPTIONS, () =>
      Promise.resolve(MOCK_RESPONSE)
    );

    expect(MOCK_RESPONSE.headers.append).toHaveBeenCalledWith(
      'Set-Cookie',
      `TestCookie=${refreshedJwt}; Max-Age=123; Path=/test-path; SameSite=Lax`
    );

    expect(result).toBe(MOCK_RESPONSE);
  });

  it('generates multiple cookies', async () => {
    const MOCK_RESPONSE = {
      headers: {
        append: jest.fn()
      }
    } as unknown as jest.Mocked<NextResponse>;
    const result = await refreshCredentials(
      MOCK_REQUEST,
      {...MOCK_OPTIONS, enableMultipleCookies: true},
      () => Promise.resolve(MOCK_RESPONSE)
    );

    expect(MOCK_RESPONSE.headers.append).toHaveBeenNthCalledWith(
      1,
      'Set-Cookie',
      'TestCookie=; Path=/test-path; Expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax'
    );

    expect(MOCK_RESPONSE.headers.append).toHaveBeenNthCalledWith(
      2,
      'Set-Cookie',
      'TestCookie.id=TEST_ID_TOKEN; Max-Age=123; Path=/test-path; SameSite=Lax'
    );

    expect(MOCK_RESPONSE.headers.append).toHaveBeenNthCalledWith(
      3,
      'Set-Cookie',
      'TestCookie.refresh=TEST_REFRESH_TOKEN; Max-Age=123; Path=/test-path; SameSite=Lax'
    );

    expect(MOCK_RESPONSE.headers.append).toHaveBeenNthCalledWith(
      4,
      'Set-Cookie',
      'TestCookie.custom=TEST_CUSTOM_TOKEN; Max-Age=123; Path=/test-path; SameSite=Lax'
    );

    expect(MOCK_RESPONSE.headers.append).toHaveBeenNthCalledWith(
      5,
      'Set-Cookie',
      'TestCookie.sig=MqBNRBcWwj7xL948-Yy89kj5dwPEf7fTACNx93rOFX4; Max-Age=123; Path=/test-path; SameSite=Lax'
    );

    expect(result).toBe(MOCK_RESPONSE);
  });

  it('generates multiple cookies with metadata', async () => {
    const MOCK_RESPONSE = {
      headers: {
        append: jest.fn()
      }
    } as unknown as jest.Mocked<NextResponse>;
    const result = await refreshCredentials(
      MOCK_REQUEST,
      {
        ...MOCK_OPTIONS,
        enableMultipleCookies: true,
        getMetadata: () => Promise.resolve({foo: 'bar'})
      },
      () => Promise.resolve(MOCK_RESPONSE)
    );

    expect(MOCK_RESPONSE.headers.append).toHaveBeenNthCalledWith(
      1,
      'Set-Cookie',
      'TestCookie=; Path=/test-path; Expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax'
    );

    expect(MOCK_RESPONSE.headers.append).toHaveBeenNthCalledWith(
      2,
      'Set-Cookie',
      'TestCookie.id=TEST_ID_TOKEN; Max-Age=123; Path=/test-path; SameSite=Lax'
    );

    expect(MOCK_RESPONSE.headers.append).toHaveBeenNthCalledWith(
      3,
      'Set-Cookie',
      'TestCookie.refresh=TEST_REFRESH_TOKEN; Max-Age=123; Path=/test-path; SameSite=Lax'
    );

    expect(MOCK_RESPONSE.headers.append).toHaveBeenNthCalledWith(
      4,
      'Set-Cookie',
      'TestCookie.custom=TEST_CUSTOM_TOKEN; Max-Age=123; Path=/test-path; SameSite=Lax'
    );

    expect(MOCK_RESPONSE.headers.append).toHaveBeenNthCalledWith(
      5,
      'Set-Cookie',
      'TestCookie.metadata=eyJmb28iOiJiYXIifQ; Max-Age=123; Path=/test-path; SameSite=Lax'
    );

    expect(MOCK_RESPONSE.headers.append).toHaveBeenNthCalledWith(
      6,
      'Set-Cookie',
      'TestCookie.sig=YICw1pt9h0SbHDrQOZYCoyapBd5Y5haBs7nnXDl4kGE; Max-Age=123; Path=/test-path; SameSite=Lax'
    );

    expect(result).toBe(MOCK_RESPONSE);
  });

  it('appends multiple cookie headers', async () => {
    const MOCK_RESPONSE = {
      headers: {
        append: jest.fn()
      }
    } as unknown as jest.Mocked<NextResponse>;
    const mockHeaders = new Headers();
    await appendAuthCookies(mockHeaders, MOCK_RESPONSE, customValue, {
      ...MOCK_OPTIONS,
      enableMultipleCookies: true
    });

    expect(MOCK_RESPONSE.headers.append).toHaveBeenNthCalledWith(
      1,
      'Set-Cookie',
      'TestCookie.id=MOCK_ID_TOKEN; Max-Age=123; Path=/test-path; SameSite=Lax'
    );

    expect(MOCK_RESPONSE.headers.append).toHaveBeenNthCalledWith(
      2,
      'Set-Cookie',
      'TestCookie.refresh=MOCK_REFRESH_TOKEN; Max-Age=123; Path=/test-path; SameSite=Lax'
    );

    expect(MOCK_RESPONSE.headers.append).toHaveBeenNthCalledWith(
      3,
      'Set-Cookie',
      'TestCookie.custom=MOCK_CUSTOM_TOKEN; Max-Age=123; Path=/test-path; SameSite=Lax'
    );

    expect(MOCK_RESPONSE.headers.append).toHaveBeenNthCalledWith(
      4,
      'Set-Cookie',
      'TestCookie.sig=AuSOlUSJENTLtShQpjf7SMRiPY4aILyFNmjr7Tc3Fig; Max-Age=123; Path=/test-path; SameSite=Lax'
    );
  });

  it('appends multiple cookie headers with metadata', async () => {
    const MOCK_RESPONSE = {
      headers: {
        append: jest.fn()
      }
    } as unknown as jest.Mocked<NextResponse>;
    const mockHeaders = new Headers();
    await appendAuthCookies(
      mockHeaders,
      MOCK_RESPONSE,
      {...customValue, metadata: {foo: 'bar'}},
      {
        ...MOCK_OPTIONS,
        enableMultipleCookies: true
      }
    );

    expect(MOCK_RESPONSE.headers.append).toHaveBeenNthCalledWith(
      1,
      'Set-Cookie',
      'TestCookie.id=MOCK_ID_TOKEN; Max-Age=123; Path=/test-path; SameSite=Lax'
    );

    expect(MOCK_RESPONSE.headers.append).toHaveBeenNthCalledWith(
      2,
      'Set-Cookie',
      'TestCookie.refresh=MOCK_REFRESH_TOKEN; Max-Age=123; Path=/test-path; SameSite=Lax'
    );

    expect(MOCK_RESPONSE.headers.append).toHaveBeenNthCalledWith(
      3,
      'Set-Cookie',
      'TestCookie.custom=MOCK_CUSTOM_TOKEN; Max-Age=123; Path=/test-path; SameSite=Lax'
    );

    expect(MOCK_RESPONSE.headers.append).toHaveBeenNthCalledWith(
      4,
      'Set-Cookie',
      'TestCookie.metadata=eyJmb28iOiJiYXIifQ; Max-Age=123; Path=/test-path; SameSite=Lax'
    );

    expect(MOCK_RESPONSE.headers.append).toHaveBeenNthCalledWith(
      5,
      'Set-Cookie',
      'TestCookie.sig=1jhc7bzIu7TiqZh5X55nJ-_ZfSWhTb7Ui8W7SdGqttA; Max-Age=123; Path=/test-path; SameSite=Lax'
    );
  });

  it('skips custom token in multiple cookie headers', async () => {
    const MOCK_RESPONSE = {
      headers: {
        append: jest.fn()
      }
    } as unknown as jest.Mocked<NextResponse>;
    const mockHeaders = new Headers();
    await appendAuthCookies(mockHeaders, MOCK_RESPONSE, customValue, {
      ...MOCK_OPTIONS,
      enableMultipleCookies: true,
      enableCustomToken: false
    });

    expect(MOCK_RESPONSE.headers.append).toHaveBeenNthCalledWith(
      1,
      'Set-Cookie',
      'TestCookie.id=MOCK_ID_TOKEN; Max-Age=123; Path=/test-path; SameSite=Lax'
    );

    expect(MOCK_RESPONSE.headers.append).toHaveBeenNthCalledWith(
      2,
      'Set-Cookie',
      'TestCookie.refresh=MOCK_REFRESH_TOKEN; Max-Age=123; Path=/test-path; SameSite=Lax'
    );

    expect(MOCK_RESPONSE.headers.append).toHaveBeenNthCalledWith(
      3,
      'Set-Cookie',
      'TestCookie.sig=kD-gd5CZhwndsyIvECTkfFsumUjj5UE1UpuxlxX5HWk; Max-Age=123; Path=/test-path; SameSite=Lax'
    );
  });

  it('appends custom auth headers', async () => {
    const MOCK_RESPONSE = {
      headers: {
        append: jest.fn(),
        get: jest.fn()
      }
    } as unknown as jest.Mocked<NextResponse>;

    await setAuthCookies(MOCK_RESPONSE.headers, MOCK_OPTIONS);

    expect(MOCK_RESPONSE.headers.get).toHaveBeenCalledWith(
      'Next-Authorization'
    );
  });

  describe('setAuthCookies', () => {
    beforeEach(() => {
      mockGetCustomIdAndRefreshTokens.mockReset();
      mockGetIdAndRefreshTokensFromRefreshToken.mockReset();
    });

    it('seeds session from client refresh token without minting a custom token', async () => {
      mockGetIdAndRefreshTokensFromRefreshToken.mockResolvedValue({
        idToken: 'TEST_ID_TOKEN',
        refreshToken: 'TEST_REFRESH_TOKEN',
        decodedIdToken: {uid: 'test-uid'}
      });
      const headers = new Headers({
        'Next-Authorization': 'Bearer CLIENT_ID_TOKEN',
        [REFRESH_TOKEN_HEADER_NAME]: 'CLIENT_REFRESH_TOKEN',
        'X-Firebase-AppCheck': 'APP_CHECK_TOKEN'
      });

      const response = await setAuthCookies(headers, {
        ...MOCK_OPTIONS,
        enableCustomToken: false,
        enableMultipleCookies: true
      });

      expect(mockGetIdAndRefreshTokensFromRefreshToken).toHaveBeenCalledWith(
        'CLIENT_ID_TOKEN',
        'CLIENT_REFRESH_TOKEN',
        {referer: '', enableCustomToken: false}
      );
      expect(mockGetCustomIdAndRefreshTokens).not.toHaveBeenCalled();
      expect(response.status).toBe(200);
      expect(response.headers.getSetCookie()).toEqual(
        expect.arrayContaining([
          'TestCookie.id=TEST_ID_TOKEN; Max-Age=123; Path=/test-path; SameSite=Lax',
          'TestCookie.refresh=TEST_REFRESH_TOKEN; Max-Age=123; Path=/test-path; SameSite=Lax'
        ])
      );
    });

    it('mints a custom token when client refresh token is not provided', async () => {
      mockGetCustomIdAndRefreshTokens.mockResolvedValue({
        idToken:
          'eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJzdWIiOiJ0ZXN0LXVpZCJ9.',
        refreshToken: 'TEST_REFRESH_TOKEN',
        customToken: 'TEST_CUSTOM_TOKEN'
      });
      const headers = new Headers({
        'Next-Authorization': 'Bearer CLIENT_ID_TOKEN',
        'X-Firebase-AppCheck': 'APP_CHECK_TOKEN'
      });

      const response = await setAuthCookies(headers, MOCK_OPTIONS);

      expect(mockGetCustomIdAndRefreshTokens).toHaveBeenCalledWith(
        'CLIENT_ID_TOKEN',
        {
          appCheckToken: 'APP_CHECK_TOKEN',
          referer: '',
          dynamicCustomClaimsKeys: undefined
        }
      );
      expect(mockGetIdAndRefreshTokensFromRefreshToken).not.toHaveBeenCalled();
      expect(response.status).toBe(200);
    });
  });
});
