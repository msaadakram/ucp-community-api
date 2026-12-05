'use client';

/* Reveal island for the real cookie jar. Nothing secret is rendered
 * server-side: the admin must click Reveal, and the full values are
 * fetched from the cookie-authenticated API only then. The textarea is
 * the exact browser-export JSON array (4-space indent) so it can be
 * copied or downloaded as-is. */

import { useState } from 'react';

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (_) {
    /* clipboard API unavailable (http, older browser) — fall back. */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch (_) {
    return false;
  }
}

export default function RealCookieViewer({ id }) {
  const [cookies, setCookies] = useState(null);
  const [json, setJson] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  async function reveal() {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const res = await fetch(`/api/ext/admin/cookies/${id}`, {
        headers: { 'x-admin-request': '1' },
        cache: 'no-store',
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error || `Fetch failed (${res.status})`);
        setBusy(false);
        return;
      }
      const list = Array.isArray(body.cookies) ? body.cookies : [];
      setCookies(list);
      setJson(JSON.stringify(list, null, 4));
    } catch (_) {
      setError('Could not reach the server');
    }
    setBusy(false);
  }

  async function copy() {
    if (!json) return;
    const ok = await copyText(json);
    setStatus(ok ? 'Copied real cookie JSON' : 'Copy failed');
    setTimeout(() => setStatus(''), 2000);
  }

  function download() {
    if (!json) return;
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cookies-${id}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setStatus('Downloaded cookies JSON');
    setTimeout(() => setStatus(''), 2000);
  }

  function hide() {
    setCookies(null);
    setJson('');
    setStatus('');
  }

  return (
    <div className="card" style={{ marginTop: 14 }}>
      <div className="row-between" style={{ marginBottom: 10 }}>
        <div>
          <h3 style={{ margin: 0 }}>Cookie JSON</h3>
          <div className="muted">
            Full decrypted values in Cookie-Editor/browser-export format —
            paste the array directly; handle like a live password.
            Cookie-Editor only writes cookies for the active tab&apos;s site.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            className="btn"
            type="button"
            onClick={reveal}
            disabled={busy}
          >
            {busy ? 'Decrypting…' : cookies ? 'Reveal again' : 'Reveal real cookies'}
          </button>
          {cookies ? (
            <>
              <button className="btn ghost" type="button" onClick={copy}>
                Copy JSON
              </button>
              <button className="btn ghost" type="button" onClick={download}>
                Download .json
              </button>
              <button className="btn danger" type="button" onClick={hide}>
                Hide
              </button>
            </>
          ) : null}
        </div>
      </div>
      {error ? <div className="error">{error}</div> : null}
      {status ? <div className="ok">{status}</div> : null}
      {cookies ? (
        <>
          <div className="muted" style={{ marginBottom: 8 }}>
            {cookies.length} cookies · browser-export format
          </div>
          <textarea
            className="json-box"
            readOnly
            spellCheck={false}
            value={json}
            rows={Math.min(34, Math.max(12, json.split('\n').length))}
            onFocus={(e) => e.currentTarget.select()}
          />
        </>
      ) : (
        <div className="muted">
          The jar stays encrypted and is not sent to this page until you
          reveal it. Every reveal is recorded in the audit log.
        </div>
      )}
    </div>
  );
}
