import {NextRequest} from 'next/server';
import {AuthError, AuthErrorCode} from '../auth/error.js';
import {
  authMiddleware,
  AuthMiddlewareOptions,
  redirectToLogin
} from './middleware.js';

const mockGetCustomIdAndRefreshTokens = jest.fn();

jest.mock('../auth/index.js', () => ({
  ...jest.requireActual('../auth/index.js'),
  getFirebaseAuth: () => ({
    getCustomIdAndRefreshTokens: mockGetCustomIdAndRefreshTokens
  })
}));

// Unsigned JWT with payload {"sub":"test-uid","user_id":"test-uid"}; only decoded, never verified
const ISSUED_ID_TOKEN = [
  Buffer.from(JSON.stringify({alg: 'none', typ: 'JWT'})).toString('base64url'),
  Buffer.from(JSON.stringify({sub: 'test-uid', user_id: 'test-uid'})).toString(
    'base64url'
  ),
  ''
].join('.');

const MIDDLEWARE_OPTIONS: AuthMiddlewareOptions<never> = {
  loginPath: '/api/login',
  logoutPath: '/api/logout',
  apiKey: 'API_KEY',
  cookieName: 'AuthToken',
  cookieSignatureKeys: ['very-secure-secret'],
  cookieSerializeOptions: {path: '/', maxAge: 123}
};

function createLoginRequest() {
  return new NextRequest('http://localhost/api/login', {
    headers: {Authorization: 'Bearer INCOMING_ID_TOKEN'}
  });
}

// Suppress "Property 'headers' does not exist on type NextResponse" error
declare module 'next/server' {
  export interface NextResponse {
    headers: Headers;
  }
}

function createRequest(pathname: string) {
  return new NextRequest(new URL(`http://localhost:3000${pathname}`));
}

function getRedirectLocation(response: Response) {
  return response.headers.get('location');
}

function isRedirect(response: Response) {
  return response.status === 307 && Boolean(getRedirectLocation(response));
}

describe('redirectToLogin', () => {
  describe('privatePaths', () => {
    it('redirects when pathname matches string private path', () => {
      const response = redirectToLogin(createRequest('/dashboard'), {
        path: '/login',
        privatePaths: ['/dashboard']
      });

      expect(isRedirect(response)).toBe(true);
      expect(getRedirectLocation(response)).toBe(
        'http://localhost:3000/login?redirect=%2Fdashboard'
      );
    });

    it('does not redirect when pathname does not match any private path', () => {
      const response = redirectToLogin(createRequest('/about'), {
        path: '/login',
        privatePaths: ['/dashboard', /^\/settings\/(\w+)/]
      });

      expect(isRedirect(response)).toBe(false);
    });

    it('redirects when pathname with trailing slash matches private path', () => {
      const response = redirectToLogin(createRequest('/dashboard/'), {
        path: '/login',
        privatePaths: ['/dashboard']
      });

      expect(isRedirect(response)).toBe(true);
    });

    it('redirects when pathname matches RegExp private path', () => {
      const response = redirectToLogin(createRequest('/settings/account'), {
        path: '/login',
        privatePaths: [/^\/settings\/(\w+)/]
      });

      expect(isRedirect(response)).toBe(true);
    });

    it('redirects when percent-encoded pathname matches RegExp private path after decoding', () => {
      const response = redirectToLogin(createRequest('/settings/%61ccount'), {
        path: '/login',
        privatePaths: [/^\/settings\/(\w+)/]
      });

      expect(isRedirect(response)).toBe(true);
      expect(getRedirectLocation(response)).toBe(
        'http://localhost:3000/login?redirect=%2Fsettings%2F%2561ccount'
      );
    });

    it('redirects when percent-encoded pathname matches string private path after decoding', () => {
      const response = redirectToLogin(createRequest('/d%61shboard'), {
        path: '/login',
        privatePaths: ['/dashboard']
      });

      expect(isRedirect(response)).toBe(true);
    });

    it('redirects when percent-encoded pathname with trailing slash matches private path after decoding', () => {
      const response = redirectToLogin(createRequest('/d%61shboard/'), {
        path: '/login',
        privatePaths: ['/dashboard']
      });

      expect(isRedirect(response)).toBe(true);
    });

    it('redirects when pathname contains malformed percent-encoding', () => {
      const response = redirectToLogin(createRequest('/settings/%E0%A4%A'), {
        path: '/login',
        privatePaths: ['/dashboard']
      });

      expect(isRedirect(response)).toBe(true);
    });

    it('matches RegExp private path with global flag consistently across calls', () => {
      const privatePaths = [/^\/settings\/(\w+)/g];

      for (let i = 0; i < 4; i++) {
        const response = redirectToLogin(createRequest('/settings/account'), {
          path: '/login',
          privatePaths
        });

        expect(isRedirect(response)).toBe(true);
      }

      expect(privatePaths[0].lastIndex).toBe(0);
    });

    it('matches RegExp private path with sticky flag consistently across calls', () => {
      const privatePaths = [/\/settings\/(\w+)/y];

      for (let i = 0; i < 4; i++) {
        const response = redirectToLogin(createRequest('/settings/account'), {
          path: '/login',
          privatePaths
        });

        expect(isRedirect(response)).toBe(true);
      }
    });
  });

  describe('publicPaths', () => {
    it('does not redirect when pathname matches public path', () => {
      const response = redirectToLogin(createRequest('/login'), {
        path: '/login',
        publicPaths: ['/login', /^\/post\/(\w+)/]
      });

      expect(isRedirect(response)).toBe(false);
    });

    it('does not redirect when pathname with trailing slash matches public path', () => {
      const response = redirectToLogin(createRequest('/login/'), {
        path: '/login',
        publicPaths: ['/login']
      });

      expect(isRedirect(response)).toBe(false);
    });

    it('does not redirect when pathname matches RegExp public path', () => {
      const response = redirectToLogin(createRequest('/post/hello'), {
        path: '/login',
        publicPaths: [/^\/post\/(\w+)/]
      });

      expect(isRedirect(response)).toBe(false);
    });

    it('redirects when pathname does not match any public path', () => {
      const response = redirectToLogin(createRequest('/dashboard'), {
        path: '/login',
        publicPaths: ['/login']
      });

      expect(isRedirect(response)).toBe(true);
    });

    it('redirects when only decoded pathname matches public path', () => {
      const response = redirectToLogin(createRequest('/post/h%65llo'), {
        path: '/login',
        publicPaths: [/^\/post\/(\w+)$/]
      });

      expect(isRedirect(response)).toBe(true);
    });

    it('does not redirect when both raw and decoded pathname match public path', () => {
      const response = redirectToLogin(createRequest('/post/h%65llo'), {
        path: '/login',
        publicPaths: [/^\/post\//]
      });

      expect(isRedirect(response)).toBe(false);
    });

    it('redirects when pathname contains malformed percent-encoding', () => {
      const response = redirectToLogin(createRequest('/post/%E0%A4%A'), {
        path: '/login',
        publicPaths: [/^\/post\//]
      });

      expect(isRedirect(response)).toBe(true);
    });

    it('matches RegExp public path with global flag consistently across calls', () => {
      const publicPaths = [/^\/post\/(\w+)/g];

      for (let i = 0; i < 4; i++) {
        const response = redirectToLogin(createRequest('/post/hello'), {
          path: '/login',
          publicPaths
        });

        expect(isRedirect(response)).toBe(false);
      }
    });
  });

  it('redirects to login by default', () => {
    const response = redirectToLogin(createRequest('/dashboard'));

    expect(isRedirect(response)).toBe(true);
  });

  it('does not redirect from login path by default', () => {
    const response = redirectToLogin(createRequest('/login'));

    expect(isRedirect(response)).toBe(false);
  });
});

describe('authMiddleware login path', () => {
  beforeEach(() => {
    mockGetCustomIdAndRefreshTokens.mockReset();
    mockGetCustomIdAndRefreshTokens.mockResolvedValue({
      idToken: ISSUED_ID_TOKEN,
      refreshToken: 'ISSUED_REFRESH_TOKEN',
      customToken: 'ISSUED_CUSTOM_TOKEN'
    });
  });

  it('passes checkRevoked option when issuing cookies', async () => {
    const response = await authMiddleware(createLoginRequest(), {
      ...MIDDLEWARE_OPTIONS,
      checkRevoked: true
    });

    expect(response.status).toBe(200);
    expect(mockGetCustomIdAndRefreshTokens).toHaveBeenCalledWith(
      'INCOMING_ID_TOKEN',
      expect.objectContaining({checkRevoked: true})
    );
    expect(response.headers.get('Set-Cookie')).toContain('AuthToken=');
  });

  it('keeps checkRevoked disabled by default', async () => {
    await authMiddleware(createLoginRequest(), MIDDLEWARE_OPTIONS);

    expect(mockGetCustomIdAndRefreshTokens).toHaveBeenCalledWith(
      'INCOMING_ID_TOKEN',
      expect.objectContaining({checkRevoked: undefined})
    );
  });

  it('responds with 401 and sets no cookies when token was revoked', async () => {
    mockGetCustomIdAndRefreshTokens.mockRejectedValue(
      new AuthError(AuthErrorCode.TOKEN_REVOKED)
    );

    const response = await authMiddleware(createLoginRequest(), {
      ...MIDDLEWARE_OPTIONS,
      checkRevoked: true
    });

    expect(response.status).toBe(401);
    expect(response.headers.get('Set-Cookie')).toBeNull();
  });
});
