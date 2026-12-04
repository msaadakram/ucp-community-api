/* Append-only audit log viewer: registration + admin actions.
 * No secrets are ever recorded. */

import { listAudit } from '@/lib/ext/audit';
import { requireAdminPage, fmtDate } from '../admin-lib';
import { Shell } from '../admin-shell';

export const dynamic = 'force-dynamic';

export default async function AdminAuditPage({ searchParams }) {
  const { username } = await requireAdminPage();
  const sp = await searchParams;
  const action = (sp?.action || '').trim();
  const targetEmail = (sp?.email || '').trim().toLowerCase();
  let events = [];
  try {
    events = await listAudit({ action, targetEmail, limit: 300 });
  } catch (_) {}

  return (
    <Shell username={username} active="audit">
      <h2 style={{ margin: '0 0 4px' }}>Audit log</h2>
      <div className="muted" style={{ marginBottom: 16 }}>
        Append-only record of registrations and admin actions. No secrets
        are ever logged. Newest first (max 300).
      </div>

      <form className="toolbar" method="get" action="/admin/audit">
        <input name="action" placeholder="action (e.g. install.registered)" defaultValue={action} />
        <input name="email" placeholder="target email" defaultValue={targetEmail} />
        <button className="btn" type="submit">Filter</button>
        <a className="btn ghost" href="/admin/audit">Clear</a>
      </form>

      <table className="tbl">
        <thead>
          <tr><th>When</th><th>Action</th><th>Actor</th><th>Target</th><th>Detail</th></tr>
        </thead>
        <tbody>
          {events.map((e) => (
            <tr key={String(e._id)}>
              <td>{fmtDate(e.createdAt)}</td>
              <td><code className="mono">{e.action}</code></td>
              <td>{e.actor || '—'}</td>
              <td>{e.targetEmail ? <code className="mono">{e.targetEmail}</code> : '—'}</td>
              <td><code className="mono">{JSON.stringify(e.meta || {})}</code></td>
            </tr>
          ))}
          {events.length === 0 ? (
            <tr><td colSpan={5} className="muted">No audit events.</td></tr>
          ) : null}
        </tbody>
      </table>
    </Shell>
  );
}
