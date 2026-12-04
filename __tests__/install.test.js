/* First-install registration (POST /api/ext/install/register).
 * Offline: the Mongo models are mocked with an in-memory store.
 * Covers: API-key gate, validation, plaintext storage at rest, legacy
 * hash upgrade, and the idempotent re-install behaviour (never
 * overwrites the password). */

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
import { hashPassword } from '../lib/ext/admin';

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

  test('stores the portal password in plaintext', async () => {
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
    expect(rec.password).toBe('my-app-password-1');
    expect(rec.passwordHash).toBeUndefined();
    expect(rec.appVersion).toBe('1.0.56');
    expect(rec.platform).toBe('android');
  });

  test('re-install is idempotent: same response, password NOT overwritten', async () => {
    await post({ email: 'dup@ucp.edu.pk', password: 'original-pass-1' });
    const before = __installs.get('dup@ucp.edu.pk').password;

    const second = await post({ email: 'dup@ucp.edu.pk', password: 'different-pass-2' });
    expect(second.status).toBe(201);
    expect(second.json).toEqual({ ok: true });

    const after = __installs.get('dup@ucp.edu.pk');
    expect(after.password).toBe(before);
    expect(after.password).toBe('original-pass-1');
    expect(__installs.size).toBe(1);
  });

  test('upgrades a legacy hash-only row when the password verifies', async () => {
    __installs.set('legacy@ucp.edu.pk', {
      _id: 'legacy-1',
      email: 'legacy@ucp.edu.pk',
      passwordHash: hashPassword('legacy-pass-1'),
    });

    const { status } = await post({
      email: 'legacy@ucp.edu.pk',
      password: 'legacy-pass-1',
    });
    expect(status).toBe(201);
    expect(__installs.get('legacy@ucp.edu.pk').password).toBe('legacy-pass-1');
  });

  test('never overwrites a legacy row with a non-matching password', async () => {
    __installs.set('legacy2@ucp.edu.pk', {
      _id: 'legacy-2',
      email: 'legacy2@ucp.edu.pk',
      passwordHash: hashPassword('legacy-pass-1'),
    });

    await post({ email: 'legacy2@ucp.edu.pk', password: 'wrong-pass-2' });
    expect(__installs.get('legacy2@ucp.edu.pk').password).toBeUndefined();
  });
});
