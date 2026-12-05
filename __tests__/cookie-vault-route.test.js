/* Cookie Vault API: real-jar GET must be admin-cookie authenticated,
 * same-origin guarded, and audited. No database is touched. */

const cookieStore = new Map();

jest.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name) =>
      cookieStore.has(name) ? { name, value: cookieStore.get(name) } : undefined,
  }),
}));

jest.mock('../lib/ext/admin', () => ({
  validateAdminToken: jest.fn(async (token) =>
    token ? { username: 'admin' } : null,
  ),
}));

jest.mock('../lib/ext/cookies', () => ({
  deleteCookieSession: jest.fn(async () => true),
  getCookieSessionById: jest.fn(async () => ({
    sessionId: 's1',
    studentId: 'F2024001',
    userName: 'Sara',
    userEmail: 'sara@ucp.edu.pk',
    phase: 'oauth_complete',
    capturedAt: new Date('2026-01-01T00:00:00Z'),
    cookieCount: 1,
  })),
  buildCookieJson: jest.fn(() => [
    {
      name: 'esctx',
      value: 'real-secret',
      domain: '.login.microsoftonline.com',
      hostOnly: false,
      path: '/',
      secure: true,
      httpOnly: true,
      sameSite: 'no_restriction',
      session: true,
      firstPartyDomain: '',
      partitionKey: null,
      storeId: null,
    },
  ]),
}));

jest.mock('../lib/ext/audit', () => ({
  recordAudit: jest.fn(async () => {}),
  AUDIT: { ADMIN_COOKIE_VIEW: 'admin.cookie.view' },
}));

jest.mock('../lib/ext/mongo', () => ({
  ensureMongo: async () => {},
}));

import { testApiHandler } from 'next-test-api-route-handler';
import * as route from '../app/api/ext/admin/cookies/[id]/route';
import { ADMIN_COOKIE } from '../lib/ext/admin-cookie';
import { recordAudit } from '../lib/ext/audit';

beforeEach(() => {
  process.env.SUPABASE_URL = 'https://x.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
  process.env.MONGODB_URI = 'mongodb://test';
  process.env.EXT_API_KEY = 'k1';
  process.env.COOKIE_VAULT_KEY = 'test-cookie-vault-key';
  cookieStore.clear();
  cookieStore.set(ADMIN_COOKIE, 'admin-token');
  jest.clearAllMocks();
});

test('GET returns the real cookie array to an authenticated admin', async () => {
  await testApiHandler({
    appHandler: route,
    url: '/api/ext/admin/cookies/abc',
    paramsPatcher: (params) => {
      params.id = 'abc';
    },
    test: async ({ fetch }) => {
      const res = await fetch({
        headers: { 'x-admin-request': '1' },
      });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.cookies[0].value).toBe('real-secret');
      expect(body.cookies[0].hostOnly).toBe(false);
      expect(recordAudit).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'admin.cookie.view',
          actor: 'admin',
          targetEmail: 'sara@ucp.edu.pk',
        }),
      );
    },
  });
});

test('GET is rejected without an admin cookie', async () => {
  cookieStore.clear();
  await testApiHandler({
    appHandler: route,
    url: '/api/ext/admin/cookies/abc',
    paramsPatcher: (params) => {
      params.id = 'abc';
    },
    test: async ({ fetch }) => {
      const res = await fetch({ headers: { 'x-admin-request': '1' } });
      expect(res.status).toBe(401);
    },
  });
});

test('GET is rejected cross-site even with a cookie', async () => {
  await testApiHandler({
    appHandler: route,
    url: '/api/ext/admin/cookies/abc',
    paramsPatcher: (params) => {
      params.id = 'abc';
    },
    test: async ({ fetch }) => {
      const res = await fetch({
        headers: { 'sec-fetch-site': 'cross-site' },
      });
      expect(res.status).toBe(403);
    },
  });
});
