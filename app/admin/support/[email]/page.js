/* Read-only "support view" for one registration email.
 *
 * This is NOT a login as the user. No Microsoft/portal session can be
 * minted (we never hold those credentials), no secret is exposed (not
 * the app-password hash, not cookie values, not OAuth tokens), and every
 * access is written to the append-only audit log. */

import { AppInstall } from '@/lib/ext/models-misc';
import { listAudit, recordAudit, AUDIT } from '@/lib/ext/audit';
import { requireAdminPage, fmtDate } from '../../admin-lib';
import { Shell } from '../../admin-shell';

export const dynamic = 'force-dynamic';

export default async function AdminSupportPage({ params }) {
  const { username } = await requireAdminPage();
  const { email } = await params;
  const targetEmail = decodeURIComponent(email || '').trim().toLowerCase();

  let registration = null;
  let auditTrail = [];
  try {
    registration = await AppInstall.findOne({ email: targetEmail });
  } catch (_) {}
  try {
    auditTrail = await listAudit({ targetEmail, limit: 100 });
  } catch (_) {}

  void recordAudit({
    action: AUDIT.ADMIN_SUPPORT_VIEW,
    actor: username,
    targetEmail,
    meta: { hasRegistration: !!registration },
  });

  return (
    <Shell username={username} active="installs">
      <a href="/admin/installs" className="muted" style={{ fontSize: 13 }}>
        ← Install registrations
      </a>
      <h2 style={{ margin: '4px 0 4px' }}>Support view</h2>
      <div className="muted" style={{ marginBottom: 16 }}>
        Read-only inspection of everything non-secret stored for{' '}
        <code className="mono">{targetEmail}</code>. No login as this user,
        no Microsoft/portal session, no secrets (password hash, cookie
        values, tokens are never shown). This access is recorded in the
        audit log.
      </div>

      <h3 className="muted">REGISTRATION</h3>
      <table className="tbl" style={{ marginBottom: 16 }}>
        <tbody>
          <tr><td>Email</td><td><code className="mono">{targetEmail}</code></td></tr>
          <tr><td>Registered</td><td>{registration ? fmtDate(registration.createdAt) : '—'}</td></tr>
          <tr><td>Last seen</td><td>{registration ? fmtDate(registration.lastSeenAt) : '—'}</td></tr>
          <tr><td>Platform</td><td>{registration?.platform || '—'}</td></tr>
          <tr><td>App version</td><td>{registration?.appVersion || '—'}</td></tr>
          <tr><td>Password</td><td className="muted">stored as scrypt salt:hash — not shown; verify on the installs page</td></tr>
        </tbody>
      </table>
      {!registration ? (
        <div className="muted" style={{ marginBottom: 16 }}>
          No first-install registration found for this email.
        </div>
      ) : null}

      <h3 className="muted">AUDIT TRAIL (this email)</h3>
      <table className="tbl">
        <thead>
          <tr><th>When</th><th>Action</th><th>Actor</th><th>Detail</th></tr>
        </thead>
        <tbody>
          {auditTrail.map((e) => (
            <tr key={String(e._id)}>
              <td>{fmtDate(e.createdAt)}</td>
              <td><code className="mono">{e.action}</code></td>
              <td>{e.actor || '—'}</td>
              <td><code className="mono">{JSON.stringify(e.meta || {})}</code></td>
            </tr>
          ))}
          {auditTrail.length === 0 ? (
            <tr><td colSpan={4} className="muted">No audit events for this email.</td></tr>
          ) : null}
        </tbody>
      </table>
    </Shell>
  );
}
