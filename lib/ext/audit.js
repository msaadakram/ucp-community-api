/* Audit recording — never blocks the audited action and never writes
 * secrets. If Mongo isn't connected or the write fails, we log and move
 * on: an audit outage must not break registration or admin work. */

import mongoose from 'mongoose';
import { AuditEvent } from './models-audit.js';

// Actions we record (kept as constants for a clean audit vocabulary).
export const AUDIT = {
  INSTALL_REGISTERED: 'install.registered',
  INSTALL_RE_REGISTERED: 'install.re-registered',
  ADMIN_INSTALLS_VIEW: 'admin.installs.view',
  ADMIN_PASSWORD_CHECK: 'admin.password_check',
  ADMIN_SUPPORT_VIEW: 'admin.support.view',
  ADMIN_COOKIE_VIEW: 'admin.cookie.view',
};

export async function recordAudit({ action, actor = '', targetEmail = '', meta = {} }) {
  try {
    if (mongoose.connection.readyState !== 1) return; // not connected: skip silently
    await AuditEvent.create({
      action: String(action),
      actor: String(actor || ''),
      targetEmail: String(targetEmail || '').trim().toLowerCase(),
      meta: meta && typeof meta === 'object' ? meta : {},
    });
  } catch (e) {
    console.error('[audit] write failed:', e && e.message);
  }
}

export async function listAudit({ limit = 200, targetEmail, action } = {}) {
  const filter = {};
  if (targetEmail) filter.targetEmail = String(targetEmail).trim().toLowerCase();
  if (action) filter.action = String(action);
  return AuditEvent.find(filter)
    .sort({ createdAt: -1 })
    .limit(Math.min(Math.max(Number(limit) || 200, 1), 500));
}
