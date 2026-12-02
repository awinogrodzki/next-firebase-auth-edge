import {NextRequest} from 'next/server';
import {AuthError, AuthErrorCode} from '../auth/error.js';
import {authMiddleware, AuthMiddlewareOptions} from './middleware.js';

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
