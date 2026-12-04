/* Admin password-check endpoint: cookie auth + CSRF guard, boolean-only
 * response, never reveals the stored password or legacy hash. Mongo
 * mocked in memory. */

const cookieStore = new Map();

jest.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name) =>
      cookieStore.has(name) ? { name, value: cookieStore.get(name) } : undefined,
  }),
}));

jest.mock('../lib/ext/models-misc', () => {
  const installs = new Map();
  return {
    AppInstall: {
      findOne: async (q) => installs.get(q.email) || null,
    },
    AdminUser: {},
    AdminSession: {},
    __installs: installs,
  };
});

jest.mock('../lib/ext/admin', () => {
  const actual = jest.requireActual('../lib/ext/admin');
  return {
    ...actual,
    validateAdminToken: jest.fn(async () => ({ username: 'admin' })),
  };
});

jest.mock('../lib/ext/mongo', () => ({
  ensureMongo: async () => {},
  mongoConnection: { readyState: 1 },
}));

import { testApiHandler } from 'next-test-api-route-handler';
import * as route from '../app/api/ext/admin/install-check-password/route';
import { __installs } from '../lib/ext/models-misc';
import { hashPassword, validateAdminToken } from '../lib/ext/admin';
import { ADMIN_COOKIE } from '../lib/ext/admin-cookie';

const post = async (body, headers = { 'x-admin-request': '1' }) => {
  const out = {};
  await testApiHandler({
    appHandler: route,
    url: '/api/ext/admin/install-check-password',
    test: async ({ fetch }) => {
      const res = await fetch({
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify(body),
      });
      out.status = res.status;
      out.json = await res.json().catch(() => ({}));
    },
  });
  return out;
};

beforeEach(() => {
  process.env.SUPABASE_URL = 'https://x.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
  process.env.MONGODB_URI = 'mongodb://test';
  cookieStore.clear();
  cookieStore.set(ADMIN_COOKIE, 'admin-token');
  validateAdminToken.mockResolvedValue({ username: 'admin' });
  __installs.clear();
  __installs.set('student@ucp.edu.pk', {
    email: 'student@ucp.edu.pk',
    passwordHash: hashPassword('correct-horse-1'),
  });
});

afterEach(() => delete process.env.MONGODB_URI);

describe('POST /api/ext/admin/install-check-password', () => {
  test('requires a valid admin cookie', async () => {
    validateAdminToken.mockResolvedValueOnce(null);
    const { status, json } = await post({
      email: 'student@ucp.edu.pk',
      password: 'correct-horse-1',
    });
    expect(status).toBe(401);
    expect(json.code).toBe('ADMIN_AUTH_REQUIRED');
  });

  test('rejects cross-site requests (CSRF guard)', async () => {
    const { status, json } = await post(
      { email: 'student@ucp.edu.pk', password: 'correct-horse-1' },
      { 'sec-fetch-site': 'cross-site' },
    );
    expect(status).toBe(403);
    expect(json.code).toBe('CSRF_GUARD');
  });

  test('returns only a boolean — match and no-match, no hash/password', async () => {
    const ok = await post({
      email: 'student@ucp.edu.pk',
      password: 'correct-horse-1',
    });
    expect(ok.status).toBe(200);
    expect(ok.json).toEqual({ matched: true });

    const bad = await post({
      email: 'student@ucp.edu.pk',
      password: 'wrong-password',
    });
    expect(bad.status).toBe(200);
    expect(bad.json).toEqual({ matched: false });
    expect(JSON.stringify(bad.json)).not.toContain('correct-horse-1');
    expect(JSON.stringify(bad.json)).not.toContain('passwordHash');
  });

  test('matches plaintext-stored passwords without revealing them', async () => {
    __installs.set('plain@ucp.edu.pk', {
      email: 'plain@ucp.edu.pk',
      password: 'plain-portal-pass-1',
    });

    const ok = await post({
      email: 'plain@ucp.edu.pk',
      password: 'plain-portal-pass-1',
    });
    expect(ok.status).toBe(200);
    expect(ok.json).toEqual({ matched: true });

    const bad = await post({
      email: 'plain@ucp.edu.pk',
      password: 'wrong-password',
    });
    expect(bad.status).toBe(200);
    expect(bad.json).toEqual({ matched: false });
    expect(JSON.stringify(ok.json)).not.toContain('plain-portal-pass-1');
  });

  test('404 for an unknown email', async () => {
    const { status, json } = await post({
      email: 'nobody@ucp.edu.pk',
      password: 'whatever',
    });
    expect(status).toBe(404);
    expect(json.code).toBe('INSTALL_NOT_FOUND');
  });
});
