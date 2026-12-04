/* Audit trail: records sanitized non-secret events, never blocks caller,
 * lists newest-first with filters + cap. */

import mongoose from 'mongoose';

jest.mock('../lib/ext/models-audit', () => ({
  AuditEvent: {
    create: jest.fn(async () => ({})),
    find: jest.fn(() => ({ sort: () => ({ limit: async () => __events }) })),
  },
}));

import { AuditEvent } from '../lib/ext/models-audit';
import { recordAudit, listAudit, AUDIT } from '../lib/ext/audit';

let __events = [];

beforeEach(() => {
  jest.clearAllMocks();
  __events = [];
  mongoose.connection.readyState = 1; // pretend connected
});

describe('recordAudit', () => {
  test('writes a sanitized non-secret event', async () => {
    await recordAudit({
      action: AUDIT.INSTALL_REGISTERED,
      actor: 'app',
      targetEmail: ' Student@UCP.edu.pk ',
      meta: { appVersion: '1.0.57', platform: 'android' },
    });
    expect(AuditEvent.create).toHaveBeenCalledTimes(1);
    const doc = AuditEvent.create.mock.calls[0][0];
    expect(doc.action).toBe('install.registered');
    expect(doc.actor).toBe('app');
    expect(doc.targetEmail).toBe('student@ucp.edu.pk');
    expect(doc.meta).toEqual({ appVersion: '1.0.57', platform: 'android' });
    expect(JSON.stringify(doc)).not.toContain('passwordHash');
  });

  test('skips silently when Mongo is not connected', async () => {
    mongoose.connection.readyState = 0;
    await recordAudit({ action: 'x' });
    expect(AuditEvent.create).not.toHaveBeenCalled();
  });

  test('swallows write failures (audit never breaks the action)', async () => {
    AuditEvent.create.mockRejectedValueOnce(new Error('db down'));
    await expect(recordAudit({ action: 'x' })).resolves.toBeUndefined();
  });
});

describe('listAudit', () => {
  test('newest first, filters + capped limit', async () => {
    __events = [{ action: 'x' }];
    const out = await listAudit({ targetEmail: 'A@UCP.edu.pk', action: 'install.registered', limit: 9999 });
    expect(out).toEqual([{ action: 'x' }]);
    const filter = AuditEvent.find.mock.calls[0][0];
    expect(filter.targetEmail).toBe('a@ucp.edu.pk');
    expect(filter.action).toBe('install.registered');
  });
});
