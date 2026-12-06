import type {NextApiResponse} from 'next';
import type {ReadonlyRequestCookies} from 'next/dist/server/web/spec-extension/adapters/request-cookies';
import type {RequestCookies} from 'next/dist/server/web/spec-extension/cookies';
import {ParsedCookies} from '../../auth/custom-token/index.js';
import {Cookie, CookieBuilder} from './builder/CookieBuilder.js';
import {CookieBuilderFactory} from './builder/CookieBuilderFactory.js';
import {MultipleCookieExpiration} from './expiration/MultipleCookieExpiration.js';
import {SingleCookieExpiration} from './expiration/SingleCookieExpiration.js';
import {CookieParserFactory} from './parser/CookieParserFactory.js';
import {CookiesProvider} from './parser/CookiesProvider.js';
import {CookieSetter} from './setter/CookieSetter.js';
import {CookieSetterFactory} from './setter/CookieSetterFactory.js';
import {NextApiResponseCookieSetter} from './setter/NextApiResponseHeadersCookieSetter.js';
import {SetAuthCookiesOptions} from './types.js';

export class AuthCookies<Metadata extends object> {
  private builder: CookieBuilder<Metadata>;
  private targetCookies: Cookie[] | null = null;

  constructor(
    private provider: CookiesProvider,
    private options: SetAuthCookiesOptions<Metadata>
  ) {
    this.builder = CookieBuilderFactory.fromOptions(options);
  }

  private shouldClearMultipleCookies() {
    return (
      !this.options.enableMultipleCookies &&
      (CookieParserFactory.hasMultipleCookies(
        this.provider,
        this.options.cookieName
      ) ||
        CookieParserFactory.hasLegacyMultipleCookies(
          this.provider,
          this.options.cookieName
        ))
    );
  }

  private shouldClearCustomTokenCookie() {
    return (
      !this.options.enableCustomToken &&
      CookieParserFactory.hasCustomTokenCookie(
        this.provider,
        this.options.cookieName
      )
    );
  }

  private shouldClearMetadataCookie(cookies: Cookie[]) {
    const metadataCookieName = `${this.options.cookieName}.metadata`;

    return (
      Boolean(this.options.enableMultipleCookies) &&
      Boolean(this.provider.get(metadataCookieName)) &&
      !cookies.some((cookie) => cookie.name === metadataCookieName)
    );
  }

  private shouldClearSingleCookie() {
    const hasSingleCookie = Boolean(this.provider.get(this.options.cookieName));

    return this.options.enableMultipleCookies && hasSingleCookie;
  }

  private clearUnusedCookies(setter: CookieSetter, cookies: Cookie[]) {
    if (this.shouldClearMultipleCookies()) {
      const expiration = new MultipleCookieExpiration(
        this.options.cookieName,
        setter
      );

      expiration.expireCookies(this.options.cookieSerializeOptions);
    } else if (this.shouldClearCustomTokenCookie()) {
      const expiration = new MultipleCookieExpiration(
        this.options.cookieName,
        setter
      );

      expiration.expireCustomCookie(this.options.cookieSerializeOptions);
    }

    if (this.shouldClearMetadataCookie(cookies)) {
      const expiration = new MultipleCookieExpiration(
        this.options.cookieName,
        setter
      );

      expiration.expireMetadataCookie(this.options.cookieSerializeOptions);
    }

    if (this.shouldClearSingleCookie()) {
      const expiration = new SingleCookieExpiration(
        this.options.cookieName,
        setter
      );

      expiration.expireCookies(this.options.cookieSerializeOptions);
    }
  }

  private async getCookies(value: ParsedCookies<Metadata>): Promise<Cookie[]> {
    const targetValue = this.options.enableCustomToken
      ? value
      : {
          idToken: value.idToken,
          refreshToken: value.refreshToken,
          metadata: value.metadata
        };

    if (this.targetCookies) {
      return this.targetCookies;
    }

    return (this.targetCookies = await this.builder.buildCookies(targetValue));
  }

  public async setAuthCookies(
    value: ParsedCookies<Metadata>,
    requestCookies: RequestCookies | ReadonlyRequestCookies
  ) {
    const cookies = await this.getCookies(value);
    const setter = CookieSetterFactory.fromRequestCookies(requestCookies);

    this.clearUnusedCookies(setter, cookies);
    setter.setCookies(cookies, this.options.cookieSerializeOptions);
  }

  public async setAuthHeaders(
    value: ParsedCookies<Metadata>,
    headers: Headers
  ) {
    const cookies = await this.getCookies(value);
    const setter = CookieSetterFactory.fromHeaders(headers);

    this.clearUnusedCookies(setter, cookies);
    setter.setCookies(cookies, this.options.cookieSerializeOptions);
  }

  public async setAuthNextApiResponseHeaders(
    value: ParsedCookies<Metadata>,
    response: NextApiResponse
  ) {
    const cookies = await this.getCookies(value);
    const setter = new NextApiResponseCookieSetter(response);

    this.clearUnusedCookies(setter, cookies);
    setter.setCookies(cookies, this.options.cookieSerializeOptions);
  }
}
