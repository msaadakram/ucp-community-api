'use client';

/* Reveal island for one cookie jar: fetches the session detail (which
 * includes jar bytes) only after an explicit click, then hides again.
 * Nothing secret renders server-side. */

import { useState } from 'react';

export default function JarReveal({ id }) {
  const [open, setOpen] = useState(false);
  const [jar, setJar] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copyStatus, setCopyStatus] = useState('');

  // Copy ONLY the masked data already returned by the reveal endpoint
  // (names, domains, first 6 chars, lengths) — no live OAuth cookie
  // values ever enter the clipboard.
  async function copyMasked() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(jar, null, 2));
      setCopyStatus('Copied masked jar');
    } catch (_) {
      setCopyStatus('Copy failed');
    }
    setTimeout(() => setCopyStatus(''), 1500);
  }

  async function reveal() {
    if (open) {
      setOpen(false);
      setJar(null);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/ext/admin/session-jar/${id}`);
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error || 'Fetch failed');
        setBusy(false);
        return;
      }
      setJar(body.cookies || []);
      setOpen(true);
    } catch (_) {
      setError('Could not reach the server');
    }
    setBusy(false);
  }

  return (
    <div>
      <button className="btn danger" type="button" onClick={reveal} disabled={busy}>
        {busy ? 'Loading…' : open ? 'Hide jar (clears bytes)' : 'Reveal cookie jar'}
      </button>
      {error ? <div className="error" style={{ marginTop: 10 }}>{error}</div> : null}
      {open && jar ? (
        <table className="tbl" style={{ marginTop: 12 }}>
          <thead>
            <tr>
              <th>Name</th>
              <th>Domain</th>
              <th>Value (masked)</th>
            </tr>
          </thead>
          <tbody>
            {jar.map((c, i) => (
              <tr key={i}>
                <td>
                  <code className="mono">{c.name}</code>
                </td>
                <td>{c.domain}</td>
                <td>
                  <code className="mono">
                    {String(c.value || '').slice(0, 6)}…
                    ({String(c.value || '').length} chars)
                  </code>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {open && jar ? (
        <button
          className="btn ghost sm"
          type="button"
          onClick={copyMasked}
          style={{ marginTop: 10 }}
        >
          {copyStatus || 'Copy masked jar'}
        </button>
      ) : null}
      <div className="muted" style={{ marginTop: 8 }}>
        Values are masked to the first 6 chars even after reveal — the copy
        button copies only that masked data, never live cookie values. Full
        bytes are only available via the API export with a Bearer token.
      </div>
    </div>
  );
}
