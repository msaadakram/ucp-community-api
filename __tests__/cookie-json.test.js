/* Cookie Vault fidelity tests: the server must keep the FULL browser
 * cookie shape and export it as the exact JSON array the admin page
 * shows/copies (including hostOnly/session/partitionKey). */

import {
  cookieToJson,
  buildCookieJson,
  buildCookieExport,
} from '../lib/ext/cookies';
import { encryptCookieList } from '../lib/ext/vault-crypto';
import { saveCookiesSchema } from '../lib/ext/schemas';
import { validateBody } from '../lib/ext/validate';

beforeEach(() => {
  process.env.SUPABASE_URL = 'https://x.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
  process.env.COOKIE_VAULT_KEY = 'test-cookie-vault-key';
});

const FULL_COOKIE = {
  name: 'esctx',
  value: 'secret-value',
  domain: '.login.microsoftonline.com',
  hostOnly: false,
  path: '/',
  secure: true,
  httpOnly: true,
  sameSite: 'no_restriction',
  session: true,
  firstPartyDomain: '',
  partitionKey: null,
  expirationDate: null,
  storeId: null,
};

describe('cookieToJson', () => {
  test('session cookie has the exact browser-export shape and key order', () => {
    const out = cookieToJson(FULL_COOKIE);
    expect(Object.keys(out)).toEqual([
      'name',
      'value',
      'domain',
      'hostOnly',
      'path',
      'secure',
      'httpOnly',
      'sameSite',
      'session',
      'firstPartyDomain',
      'partitionKey',
      'storeId',
    ]);
    const { expirationDate: _ignored, ...expected } = FULL_COOKIE;
    expect(out).toEqual(expected);
    expect(out).not.toHaveProperty('expirationDate');
  });

  test('persistent cookie includes expirationDate before storeId', () => {
    const out = cookieToJson({
      ...FULL_COOKIE,
      session: false,
      expirationDate: 1796449680.386,
    });
    expect(Object.keys(out)).toEqual([
      'name',
      'value',
      'domain',
      'hostOnly',
      'path',
      'secure',
      'httpOnly',
      'sameSite',
      'session',
      'firstPartyDomain',
      'partitionKey',
      'expirationDate',
      'storeId',
    ]);
    expect(out.expirationDate).toBe(1796449680.386);
  });
});

describe('saveCookiesSchema', () => {
  test('accepts and preserves full cookie fields', () => {
    const checked = validateBody(saveCookiesSchema, {
      sessionId: 'tab-1-oauth_complete-1234567890123',
      studentId: 'F2024001',
      phase: 'oauth_complete',
      consent: true,
      triggerUrl: 'https://horizon.ucp.edu.pk/auth_oauth/microsoft/signin',
      cookies: [FULL_COOKIE],
    });
    expect(checked.response).toBeUndefined();
    expect(checked.value.cookies[0]).toMatchObject({
      hostOnly: false,
      session: true,
      firstPartyDomain: '',
      partitionKey: null,
      sameSite: 'no_restriction',
    });
  });

  test('keeps a Chrome partitionKey object', () => {
    const checked = validateBody(saveCookiesSchema, {
      sessionId: 'tab-1-oauth_complete-1234567890123',
      studentId: 'F2024001',
      phase: 'oauth_complete',
      consent: true,
      triggerUrl: 'https://horizon.ucp.edu.pk/auth_oauth/microsoft/signin',
      cookies: [
        {
          ...FULL_COOKIE,
          partitionKey: {
            topLevelSite: 'https://horizon.ucp.edu.pk',
            hasCrossSiteAncestor: false,
          },
        },
      ],
    });
    expect(checked.value.cookies[0].partitionKey).toEqual({
      topLevelSite: 'https://horizon.ucp.edu.pk',
      hasCrossSiteAncestor: false,
    });
  });
});

describe('vault export', () => {
  test('decrypts and normalizes stored cookies', () => {
    const doc = {
      sessionId: 's1',
      userName: 'u',
      userEmail: 'u@ucp.edu.pk',
      cookies: encryptCookieList([FULL_COOKIE]),
    };
    const list = buildCookieJson(doc);
    expect(list[0].value).toBe('secret-value');
    expect(list[0].session).toBe(true);
    const exported = buildCookieExport(doc);
    expect(exported.cookies[0].value).toBe('secret-value');
  });
});
