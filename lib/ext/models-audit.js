/* Append-only admin/security audit trail. One document per event.
 * NEVER store secrets here: no passwords, no hashes, no cookie values,
 * no OAuth tokens. Meta holds only non-secret context. */

import mongoose from 'mongoose';

const AuditEventSchema = new mongoose.Schema({
  action: { type: String, required: true },
  actor: { type: String, default: '' },
  targetEmail: { type: String, default: '', lowercase: true },
  meta: { type: mongoose.Schema.Types.Mixed, default: {} },
  createdAt: { type: Date, default: Date.now },
});

AuditEventSchema.index({ createdAt: -1 });
AuditEventSchema.index({ targetEmail: 1, createdAt: -1 });

export const AuditEvent =
  mongoose.models.AuditEvent ||
  mongoose.model('AuditEvent', AuditEventSchema, 'audit_log');
