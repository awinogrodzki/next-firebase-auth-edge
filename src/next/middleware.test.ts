import {NextRequest} from 'next/server';
import {redirectToLogin} from './middleware.js';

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
