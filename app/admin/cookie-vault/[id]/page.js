/* Single real-cookie inspector. Metadata is server-rendered; the actual
 * cookie values are fetched by the client island only after the admin
 * explicitly clicks "Reveal real cookies". */

import { getCookieSessionById } from '@/lib/ext/cookies';
import { requireAdminPage, fmtDate } from '../../admin-lib';
import { Shell } from '../../admin-shell';
import RealCookieViewer from './real-cookie-viewer';

export const dynamic = 'force-dynamic';

export default async function AdminCookieVaultDetailPage({ params }) {
  const { username } = await requireAdminPage();
  const { id } = await params;
  const s = await getCookieSessionById(id).catch(() => null);
  if (!s) {
    return (
      <Shell username={username} active="cookievault">
        <div className="error">Session not found.</div>
        <a href="/admin/cookie-vault">← Back to Cookie Vault</a>
      </Shell>
    );
  }

  return (
    <Shell username={username} active="cookievault">
      <a href="/admin/cookie-vault">← Back to Cookie Vault</a>
      <h2 style={{ margin: '8px 0 4px' }}>Real cookies</h2>
      <div className="muted" style={{ marginBottom: 16 }}>
        Decrypted only for this reveal. Copy the JSON array and paste it
        into the cookie tool / browser session you are restoring.
      </div>
      <div className="grid">
        <div className="card">
          <h3>Student</h3>
          <div className="big" style={{ fontSize: 18 }}>
            {s.studentId || '—'}
          </div>
          <div className="sub">
            {s.userName || '—'} · {s.userEmail || '—'}
          </div>
        </div>
        <div className="card">
          <h3>Phase</h3>
          <div className="big" style={{ fontSize: 18 }}>
            {s.phase}
          </div>
          <div className="sub">{s.source}</div>
        </div>
        <div className="card">
          <h3>Cookies</h3>
          <div className="big">{s.cookieCount}</div>
          <div className="sub">{fmtDate(s.capturedAt)}</div>
        </div>
      </div>
      <table className="tbl" style={{ marginBottom: 14 }}>
        <tbody>
          <tr>
            <th>Session ID</th>
            <td>
              <code className="mono">{s.sessionId}</code>
            </td>
          </tr>
          <tr>
            <th>Trigger URL</th>
            <td>
              <code className="mono">{s.triggerUrl}</code>
            </td>
          </tr>
          <tr>
            <th>Domains</th>
            <td>{(s.domains || []).join(', ') || '—'}</td>
          </tr>
          <tr>
            <th>User agent</th>
            <td className="muted">{s.userAgent || '—'}</td>
          </tr>
        </tbody>
      </table>
      <RealCookieViewer id={String(s._id)} />
    </Shell>
  );
}
