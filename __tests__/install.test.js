/* First-install registration (POST /api/ext/install/register).
 * Offline: the Mongo models are mocked with an in-memory store.
 * Covers: API-key gate, validation, scrypt hashing at rest, and the
 * idempotent re-install behaviour (never overwrites the password). */

jest.mock('../lib/ext/models-misc', () => {
  const installs = new Map();
  let seq = 0;
  const AppInstall = {
    findOne: async (q) => installs.get(q.email) || null,
    create: async (doc) => {
      const rec = {
        _id: `install-${++seq}`,
        createdAt: new Date(),
        lastSeenAt: new Date(),
        ...doc,
      };
      installs.set(rec.email, rec);
      return rec;
    },
    updateOne: async (q, update) => {
      // Service updates by { _id }; resolve the doc that way.
      const target = [...installs.values()].find(
        (r) => String(r._id) === String(q && q._id),
      );
      if (target && update && update.$set) Object.assign(target, update.$set);
      return { acknowledged: true };
    },
  };
  return {
    AppInstall,
    AdminUser: {},
    AdminSession: {},
    Privacy: {},
    EarnUser: {},
    RewardToken: {},
    __installs: installs,
  };
});

jest.mock('../lib/ext/mongo', () => ({
  ensureMongo: async () => {},
  mongoConnection: { readyState: 1 },
}));

import { testApiHandler } from 'next-test-api-route-handler';
import * as route from '../app/api/ext/install/register/route';
import { __installs } from '../lib/ext/models-misc';
import { verifyPassword } from '../lib/ext/admin';

const post = async (body, headers = { 'x-api-key': 'k-test' }) => {
  const out = {};
  await testApiHandler({
    appHandler: route,
    url: '/api/ext/install/register',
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
  process.env.EXT_API_KEY = 'k-test';
  process.env.MONGODB_URI = 'mongodb://test';
  __installs.clear();
});

afterEach(() => {
  delete process.env.EXT_API_KEY;
  delete process.env.MONGODB_URI;
});

describe('POST /api/ext/install/register', () => {
  test('rejects callers without the x-api-key', async () => {
    const { status, json } = await post(
      { email: 'a@ucp.edu.pk', password: 'supersecret1' },
      {},
    );
    expect(status).toBe(401);
    expect(json.code).toBe('EXT_KEY_REQUIRED');
  });

  test('rejects non-university emails and short passwords', async () => {
    const badEmail = await post({ email: 'a@gmail.com', password: 'supersecret1' });
    expect(badEmail.status).toBe(400);
    expect(badEmail.json.code).toBe('VALIDATION_ERROR');

    const shortPw = await post({ email: 'a@ucp.edu.pk', password: 'short' });
    expect(shortPw.status).toBe(400);
  });

  test('stores a scrypt hash, never the plaintext password', async () => {
    const { status, json } = await post({
      email: 'New.Student@ucp.edu.pk',
      password: 'my-app-password-1',
      appVersion: '1.0.56',
      platform: 'android',
    });
    expect(status).toBe(201);
    expect(json).toEqual({ ok: true });

    const rec = __installs.get('new.student@ucp.edu.pk'); // lowercased
    expect(rec).toBeTruthy();
    expect(rec.passwordHash).not.toContain('my-app-password-1');
    expect(rec.passwordHash.split(':')).toHaveLength(2); // salt:hash
    expect(verifyPassword('my-app-password-1', rec.passwordHash)).toBe(true);
    expect(rec.appVersion).toBe('1.0.56');
    expect(rec.platform).toBe('android');
  });

  test('re-install is idempotent: same response, password NOT overwritten', async () => {
    await post({ email: 'dup@ucp.edu.pk', password: 'original-pass-1' });
    const before = __installs.get('dup@ucp.edu.pk').passwordHash;

    const second = await post({ email: 'dup@ucp.edu.pk', password: 'different-pass-2' });
    expect(second.status).toBe(201);
    expect(second.json).toEqual({ ok: true });

    const after = __installs.get('dup@ucp.edu.pk');
    expect(after.passwordHash).toBe(before);
    expect(verifyPassword('original-pass-1', after.passwordHash)).toBe(true);
    expect(verifyPassword('different-pass-2', after.passwordHash)).toBe(false);
    expect(__installs.size).toBe(1);
  });
});
