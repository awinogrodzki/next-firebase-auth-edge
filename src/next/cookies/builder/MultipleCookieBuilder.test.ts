import {MultipleCookiesParser} from '../parser/MultipleCookiesParser.js';
import {ObjectCookiesProvider} from '../parser/ObjectCookiesProvider.js';
import {MultipleCookieBuilder} from './MultipleCookieBuilder.js';

describe('MultipleCookieBuilder', () => {
  it('should create four cookies, representing all tokens and signature', async () => {
    const builder = new MultipleCookieBuilder('TestCookie', ['secret']);

    expect(
      await builder.buildCookies({
        idToken: 'id-token',
        refreshToken: 'refresh-token',
        customToken: 'custom-token',
        metadata: {}
      })
    ).toEqual([
      {
        name: 'TestCookie.id',
        value: 'id-token'
      },
      {
        name: 'TestCookie.refresh',
        value: 'refresh-token'
      },
      {
        name: 'TestCookie.custom',
        value: 'custom-token'
      },
      {
        name: 'TestCookie.sig',
        value: 'QupyAMaPmI6d90CqB0lvec5Q517onmUvXEk6bONTQM0'
      }
    ]);
  });

  it('should create cookies with metadata and signature', async () => {
    const builder = new MultipleCookieBuilder('TestCookie', ['secret']);

    expect(
      await builder.buildCookies({
        idToken: 'id-token',
        refreshToken: 'refresh-token',
        customToken: 'custom-token',
        metadata: {foo: 'bar'}
      })
    ).toEqual([
      {
        name: 'TestCookie.id',
        value: 'id-token'
      },
      {
        name: 'TestCookie.refresh',
        value: 'refresh-token'
      },
      {
        name: 'TestCookie.custom',
        value: 'custom-token'
      },
      {
        name: 'TestCookie.metadata',
        value: 'eyJmb28iOiJiYXIifQ'
      },
      {
        name: 'TestCookie.sig',
        value: '4LS2ty2sdecHjVR9dSSMO8jY0gvITmMgJH1stLFKVlA'
      }
    ]);
  });

  it('should skip custom token if not provided', async () => {
    const builder = new MultipleCookieBuilder('TestCookie', ['secret']);

    expect(
      await builder.buildCookies({
        idToken: 'id-token',
        refreshToken: 'refresh-token',
        metadata: {}
      })
    ).toEqual([
      {
        name: 'TestCookie.id',
        value: 'id-token'
      },
      {
        name: 'TestCookie.refresh',
        value: 'refresh-token'
      },
      {
        name: 'TestCookie.sig',
        value: 'g-7yXxxJfMmzsR7BqkJjguoUWsOqCTGz2AndxjJBrkw'
      }
    ]);
  });

  it('should skip metadata cookie if metadata contains only undefined values', async () => {
    const builder = new MultipleCookieBuilder('TestCookie', ['secret']);

    expect(
      await builder.buildCookies({
        idToken: 'id-token',
        refreshToken: 'refresh-token',
        metadata: {foo: undefined}
      })
    ).toEqual([
      {
        name: 'TestCookie.id',
        value: 'id-token'
      },
      {
        name: 'TestCookie.refresh',
        value: 'refresh-token'
      },
      {
        name: 'TestCookie.sig',
        value: 'g-7yXxxJfMmzsR7BqkJjguoUWsOqCTGz2AndxjJBrkw'
      }
    ]);
  });

  it.each([
    {},
    {foo: undefined},
    {foo: 'bar', baz: undefined},
    {nested: {foo: undefined}, date: new Date(0)}
  ])(
    'should build cookies that can be parsed back with metadata %p',
    async (metadata) => {
      const builder = new MultipleCookieBuilder<object>('TestCookie', [
        'secret'
      ]);
      const cookies = await builder.buildCookies({
        idToken: 'id-token',
        refreshToken: 'refresh-token',
        customToken: 'custom-token',
        metadata
      });
      const provider = new ObjectCookiesProvider(
        Object.fromEntries(cookies.map(({name, value}) => [name, value]))
      );
      const parser = new MultipleCookiesParser(provider, 'TestCookie', [
        'secret'
      ]);

      expect(await parser.parseCookies()).toEqual({
        idToken: 'id-token',
        refreshToken: 'refresh-token',
        customToken: 'custom-token',
        metadata: JSON.parse(JSON.stringify(metadata))
      });
    }
  );
});
