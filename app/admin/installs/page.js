/* Admin installs panel: first-install registrations (email + portal
 * password). Passwords are stored in plaintext at the product owner's
 * explicit request so they can be viewed and copied here. Treat this
 * page as highly sensitive. "Check password" compares a candidate
 * server-side and reveals only a boolean. */

import { AppInstall } from '@/lib/ext/models-misc';
import { recordAudit, AUDIT } from '@/lib/ext/audit';
import { requireAdminPage, fmtDate } from '../admin-lib';
import { Shell } from '../admin-shell';
import { CopyButton, PasswordCheckForm } from './install-tools';

export const dynamic = 'force-dynamic';

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export default async function AdminInstallsPage({ searchParams }) {
  const { username } = await requireAdminPage();
  const sp = await searchParams;
  const q = (sp?.q || '').trim().toLowerCase();
  let rows = [];
  let total = 0;
  try {
    const filter = q
      ? { email: { $regex: escapeRegex(q), $options: 'i' } }
      : {};
    const [docs, count] = await Promise.all([
      AppInstall.find(filter).sort({ createdAt: -1 }).limit(200),
      AppInstall.countDocuments(filter),
    ]);
    rows = docs || [];
    total = count || 0;
  } catch (_) {
    // DB hiccup: render an empty table rather than a broken panel.
  }

  void recordAudit({
    action: AUDIT.ADMIN_INSTALLS_VIEW,
    actor: username,
    meta: { q, shown: rows.length, total },
  });

  return (
    <Shell username={username} active="installs">
      <h2 style={{ margin: '0 0 4px' }}>Install registrations</h2>
      <div className="muted" style={{ marginBottom: 16 }}>
        One row per fresh app install. Passwords are stored in plaintext
        so they can be viewed and copied below — treat this page as
        highly sensitive. Legacy rows created before this change only
        have a scrypt hash and cannot be recovered.
      </div>

      <form className="toolbar" method="get" action="/admin/installs">
        <input name="q" placeholder="Email contains…" defaultValue={q} />
        <button className="btn" type="submit">Filter</button>
        <a className="btn ghost" href="/admin/installs">Clear</a>
      </form>

      <div className="card" style={{ marginBottom: 16 }}>
        <h3>Check a password (match / no match only)</h3>
        <PasswordCheckForm />
      </div>

      <div className="muted" style={{ marginBottom: 8 }}>
        Showing {rows.length} of {total} registrations (newest first, max 200).
      </div>
      <table className="tbl">
        <thead>
          <tr>
            <th>Email</th>
            <th>Registered</th>
            <th>Platform</th>
            <th>App</th>
            <th>Password (plaintext)</th>
            <th>Support</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((d) => (
            <tr key={String(d._id)}>
              <td>
                <code className="mono">{d.email}</code>
                <CopyButton text={d.email} label="Copy email" />
              </td>
              <td>{fmtDate(d.createdAt)}</td>
              <td>{d.platform || '—'}</td>
              <td>{d.appVersion || '—'}</td>
              <td>
                {d.password ? (
                  <>
                    <code className="mono">{d.password}</code>
                    <CopyButton text={d.password} label="Copy password" />
                  </>
                ) : (
                  <>
                    <code className="mono muted">
                      {d.passwordHash || '—'}
                    </code>
                    <CopyButton text={d.passwordHash} label="Copy legacy hash" />
                  </>
                )}
              </td>
              <td>
                <a className="btn ghost sm" href={`/admin/support/${encodeURIComponent(d.email)}`}>
                  Support →
                </a>
              </td>
            </tr>
          ))}
          {rows.length === 0 ? (
            <tr>
              <td colSpan={6} className="muted">
                No registrations{q ? ' match this filter' : ' yet'}.
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </Shell>
  );
}
