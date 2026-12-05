/* Cookie Vault — the admin-only "real cookies" surface. The list is
 * metadata only; opening a row loads the decrypted jar behind an
 * explicit reveal click on the detail page. */

import { listCookieSessions } from '@/lib/ext/cookies';
import { requireAdminPage, fmtDate } from '../admin-lib';
import { Shell } from '../admin-shell';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 20;

export default async function AdminCookieVaultPage({ searchParams }) {
  const { username } = await requireAdminPage();
  const sp = await searchParams;
  const q = {
    page: Number(sp?.page) || 1,
    limit: PAGE_SIZE,
    phase: (sp?.phase || '').trim() || undefined,
    studentId: (sp?.studentId || '').trim() || undefined,
    userEmail: (sp?.userEmail || '').trim() || undefined,
  };
  const data = await listCookieSessions(q);

  return (
    <Shell username={username} active="cookievault">
      <div className="row-between" style={{ marginBottom: 12 }}>
        <div>
          <h2 style={{ margin: '0 0 4px' }}>Cookie Vault</h2>
          <div className="muted">
            {data.total} stored jars · open a row to reveal the REAL
            cookies as a copyable JSON array. Values are encrypted at rest
            and only decrypted for an authenticated admin reveal.
          </div>
        </div>
        <a className="btn ghost" href="/admin/cookies">
          Session list →
        </a>
      </div>
      <form className="toolbar" method="get" action="/admin/cookie-vault">
        <select name="phase" defaultValue={sp?.phase || ''}>
          <option value="">all phases</option>
          <option value="oauth_start">oauth_start</option>
          <option value="oauth_complete">oauth_complete</option>
          <option value="app_session">app_session</option>
        </select>
        <input
          name="studentId"
          placeholder="Student ID…"
          defaultValue={sp?.studentId || ''}
        />
        <input
          name="userEmail"
          placeholder="Email…"
          defaultValue={sp?.userEmail || ''}
        />
        <button className="btn" type="submit">
          Filter
        </button>
        <a className="btn ghost" href="/admin/cookie-vault">
          Clear
        </a>
      </form>
      <table className="tbl">
        <thead>
          <tr>
            <th>Student / Email</th>
            <th>Phase</th>
            <th>Cookies</th>
            <th>Captured</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {data.items.map((s) => (
            <tr key={String(s._id)}>
              <td>
                <code className="mono">{s.studentId || '—'}</code>
                <br />
                {s.userEmail || '—'}
              </td>
              <td>
                <span
                  className={`pill ${s.phase === 'oauth_complete' ? 'g' : 'y'}`}
                >
                  {s.phase}
                </span>
              </td>
              <td>{s.cookieCount}</td>
              <td>{fmtDate(s.capturedAt)}</td>
              <td>
                <a href={`/admin/cookie-vault/${String(s._id)}`}>
                  View real cookies →
                </a>
              </td>
            </tr>
          ))}
          {data.items.length === 0 ? (
            <tr>
              <td colSpan={5} className="muted">
                No sessions match.
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
      <div className="pager">
        {data.page > 1 ? (
          <a
            className="btn ghost"
            href={`/admin/cookie-vault?page=${data.page - 1}`}
          >
            ← Prev
          </a>
        ) : null}
        <span>
          Page {data.page} of {data.pages} ({data.total} total)
        </span>
        {data.page < data.pages ? (
          <a
            className="btn ghost"
            href={`/admin/cookie-vault?page=${data.page + 1}`}
          >
            Next →
          </a>
        ) : null}
      </div>
    </Shell>
  );
}
