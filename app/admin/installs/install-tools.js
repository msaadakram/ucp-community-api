'use client';

/* Small client islands for the installs page: copy-to-clipboard buttons
 * and the password-check form (which never sends a password to the page
 * HTML — only a POST to the guarded verification endpoint). */

import { useState } from 'react';

export function CopyButton({ text, label = 'Copy' }) {
  const [status, setStatus] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(String(text ?? ''));
      setStatus('Copied');
    } catch (_) {
      setStatus('Copy failed');
    }
    setTimeout(() => setStatus(''), 1500);
  }
  return (
    <button
      className="btn ghost sm"
      type="button"
      onClick={copy}
      disabled={!text}
      style={{ marginLeft: 6 }}
    >
      {status || label}
    </button>
  );
}

export function PasswordCheckForm() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setResult('');
    try {
      const res = await fetch('/api/ext/admin/install-check-password', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-admin-request': '1',
        },
        body: JSON.stringify({ email, password }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setResult(body.error || 'Check failed');
      } else {
        setResult(
          body.matched
            ? '✅ Password matches the stored hash.'
            : '❌ Password does NOT match the stored hash.',
        );
      }
    } catch (_) {
      setResult('Could not reach the server');
    }
    setBusy(false);
  }

  return (
    <form className="toolbar" onSubmit={submit} style={{ flexWrap: 'wrap' }}>
      <input
        name="email"
        type="email"
        placeholder="student@ucp.edu.pk"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        required
      />
      <input
        name="password"
        type="password"
        placeholder="Candidate password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoComplete="off"
        required
      />
      <button className="btn" type="submit" disabled={busy}>
        {busy ? 'Checking…' : 'Check password'}
      </button>
      {result ? (
        <span className={result.startsWith('✅') ? 'ok' : 'muted'}>
          {result}
        </span>
      ) : null}
    </form>
  );
}
