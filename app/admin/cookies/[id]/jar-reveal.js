'use client';

/* Reveal island for one cookie jar: fetches the session detail (which
 * includes jar bytes) only after an explicit click, then hides again.
 * Nothing secret renders server-side. */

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

export default function JarReveal({ id }) {
  const [open, setOpen] = useState(false);
  const [jar, setJar] = useState(null);
  const [busy, setBusy] = useState(false);
  const [copyBusy, setCopyBusy] = useState(false);
  const [error, setError] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const [realStatus, setRealStatus] = useState('');

  // Copy ONLY the masked data already returned by the reveal endpoint
  // (names, domains, first 6 chars, lengths) — no live OAuth cookie
  // values ever enter the clipboard.
  async function copyMasked() {
    const ok = await copyText(JSON.stringify(jar, null, 2));
    setCopyStatus(ok ? 'Copied masked jar' : 'Copy failed');
    setTimeout(() => setCopyStatus(''), 1500);
  }

  // The old "copy" produced masked values, which Cookie-Editor cannot
  // import (and which never grant access). Copy the real browser-export
  // array instead — the same endpoint the Cookie Vault uses, audited.
  async function copyReal() {
    setCopyBusy(true);
    setError('');
    setRealStatus('');
    try {
      const res = await fetch(`/api/ext/admin/cookies/${id}`, {
        headers: { 'x-admin-request': '1' },
        cache: 'no-store',
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error || `Copy failed (${res.status})`);
        return;
      }
      const list = Array.isArray(body.cookies) ? body.cookies : [];
      if (!list.length) {
        setError('This jar has no cookies to copy.');
        return;
      }
      const ok = await copyText(JSON.stringify(list, null, 4));
      setRealStatus(ok ? 'Copied real cookie JSON' : 'Copy failed');
    } catch (_) {
      setError('Could not reach the server');
    } finally {
      setCopyBusy(false);
      setTimeout(() => setRealStatus(''), 2500);
    }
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
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button
          className="btn danger"
          type="button"
          onClick={reveal}
          disabled={busy}
        >
          {busy
            ? 'Loading…'
            : open
              ? 'Hide jar (clears bytes)'
              : 'Reveal cookie jar'}
        </button>
        <button
          className="btn"
          type="button"
          onClick={copyReal}
          disabled={copyBusy}
        >
          {copyBusy
            ? 'Fetching…'
            : realStatus || 'Copy real cookies (Cookie-Editor)'}
        </button>
        {open && jar ? (
          <button
            className="btn ghost sm"
            type="button"
            onClick={copyMasked}
          >
            {copyStatus || 'Copy masked'}
          </button>
        ) : null}
      </div>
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
      <div className="muted" style={{ marginTop: 8 }}>
        The table above is masked. <strong>Copy real cookies</strong> copies
        the full browser-export JSON array — the exact format Cookie-Editor
        and the <a href={`/admin/cookie-vault/${id}`}>Cookie Vault</a> use.
        Every reveal is audited. <strong>Copy masked</strong> copies only
        the safe preview values. Cookie-Editor only writes cookies for the
        active tab&apos;s site, so open the matching Microsoft/UCP page
        before importing.
      </div>
    </div>
  );
}
