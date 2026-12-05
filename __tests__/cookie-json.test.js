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

describe('legacy / Cookie-Editor compatibility', () => {
  // Old extension versions stored only these fields (no hostOnly,
  // session, firstPartyDomain or partitionKey).
  const LEGACY = {
    name: 'ESTSAUTH',
    value: 'legacy-secret',
    domain: '.login.microsoftonline.com',
    path: '/',
    secure: true,
    httpOnly: true,
    sameSite: 'no_restriction',
    expirationDate: 1796449680,
    storeId: '0',
  };

  test('old rows gain derived hostOnly/session/firstPartyDomain/partitionKey', () => {
    const out = cookieToJson(LEGACY);
    expect(out).toMatchObject({
      hostOnly: false,
      session: false,
      firstPartyDomain: '',
      partitionKey: null,
      storeId: '0',
    });
  });

  test('host-only domain without a leading dot is marked hostOnly', () => {
    expect(
      cookieToJson({ ...LEGACY, domain: 'login.microsoftonline.com' }).hostOnly,
    ).toBe(true);
  });

  test('sameSite none is normalized to no_restriction and secure', () => {
    const out = cookieToJson({ ...LEGACY, sameSite: 'none', secure: false });
    expect(out.sameSite).toBe('no_restriction');
    expect(out.secure).toBe(true);
  });

  test('millisecond expiry is converted to Unix seconds', () => {
    const out = cookieToJson({
      ...LEGACY,
      expirationDate: 1796449680386,
    });
    expect(out.expirationDate).toBeCloseTo(1796449680.386, 3);
  });

  test('Date and ISO expiry are converted to Unix seconds', () => {
    const date = new Date('2026-12-05T00:00:00Z');
    const expected = date.getTime() / 1000;
    expect(
      cookieToJson({ ...LEGACY, expirationDate: date }).expirationDate,
    ).toBe(expected);
    expect(
      cookieToJson({ ...LEGACY, expirationDate: date.toISOString() })
        .expirationDate,
    ).toBe(expected);
  });

  test('string partitionKey is wrapped for chrome.cookies.set', () => {
    const out = cookieToJson({
      ...LEGACY,
      partitionKey: 'https://horizon.ucp.edu.pk',
    });
    expect(out.partitionKey).toEqual({
      topLevelSite: 'https://horizon.ucp.edu.pk',
    });
  });

  test('invalid expiry becomes a session cookie', () => {
    const out = cookieToJson({ ...LEGACY, expirationDate: 'not-a-date' });
    expect(out.session).toBe(true);
    expect(out).not.toHaveProperty('expirationDate');
  });

  test('numeric storeId becomes a string and empty becomes null', () => {
    expect(cookieToJson({ ...LEGACY, storeId: 0 }).storeId).toBe('0');
    expect(cookieToJson({ ...LEGACY, storeId: '' }).storeId).toBeNull();
  });

  test('buildCookieJson normalizes a legacy encrypted jar', () => {
    const doc = {
      cookies: encryptCookieList([
        {
          ...LEGACY,
          sameSite: 'None',
          secure: false,
          expirationDate: 0,
          storeId: 0,
        },
      ]),
    };
    const [c] = buildCookieJson(doc);
    expect(c.sameSite).toBe('no_restriction');
    expect(c.secure).toBe(true);
    expect(c.session).toBe(true);
    expect(c).not.toHaveProperty('expirationDate');
    expect(c.storeId).toBe('0');
    expect(c.hostOnly).toBe(false);
  });

  test('every exported field is safe for Cookie-Editor/chrome.cookies.set', () => {
    const list = [
      LEGACY,
      {
        ...LEGACY,
        domain: 'login.microsoftonline.com',
        sameSite: 'none',
        secure: false,
      },
      { ...LEGACY, sameSite: 'lax', expirationDate: null },
      {
        ...LEGACY,
        sameSite: 'unspecified',
        expirationDate: '2030-01-01T00:00:00Z',
      },
    ].map(cookieToJson);
    const sameSiteValues = new Set([
      'no_restriction',
      'lax',
      'strict',
      'unspecified',
    ]);
    for (const c of list) {
      expect(sameSiteValues.has(c.sameSite)).toBe(true);
      expect(typeof c.hostOnly).toBe('boolean');
      expect(typeof c.session).toBe('boolean');
      if (c.expirationDate !== undefined) {
        expect(typeof c.expirationDate).toBe('number');
        expect(Number.isFinite(c.expirationDate)).toBe(true);
      }
      if (c.partitionKey !== null) {
        expect(typeof c.partitionKey.topLevelSite).toBe('string');
      }
      expect(typeof c.storeId === 'string' || c.storeId === null).toBe(true);
    }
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
