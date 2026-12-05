import { json } from '@/lib/respond';
import { cookies } from 'next/headers';
import { validateAdminToken } from '@/lib/ext/admin';
import {
  deleteCookieSession,
  getCookieSessionById,
  buildCookieJson,
} from '@/lib/ext/cookies';
import { recordAudit, AUDIT } from '@/lib/ext/audit';
import { isVaultConfigured } from '@/lib/ext/vault-crypto';
import { extError } from '@/lib/ext/validate';
import { extRoute, requireSameOrigin } from '@/lib/ext/route';
import { ADMIN_COOKIE } from '@/lib/ext/admin-cookie';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* GET /api/ext/admin/cookies/:id — the REAL (decrypted) cookie jar in
 * browser-export JSON shape. This is the admin-only endpoint behind the
 * Cookie Vault page. Cookie-auth (httpOnly admin session) + same-origin
 * guard; every reveal is audited without logging secret values. */
export async function GET(req, { params }) {
  const { origin, response } = await extRoute(req, 'read', { requireKey: false });
  if (response) return response;
  const store = await cookies();
  const session = await validateAdminToken(
    store.get(ADMIN_COOKIE)?.value || null,
  ).catch(() => null);
  if (!session) {
    return json(
      { error: 'Unauthorized', code: 'ADMIN_AUTH_REQUIRED' },
      { status: 401, origin },
    );
  }
  if (!requireSameOrigin(req)) {
    return json(
      { error: 'Same-origin required', code: 'CSRF_GUARD' },
      { status: 403, origin },
    );
  }
  if (!isVaultConfigured()) {
    return json(
      {
        error: 'COOKIE_VAULT_KEY is not set — jars cannot be decrypted.',
        code: 'COOKIE_VAULT_UNCONFIGURED',
      },
      { status: 503, origin },
    );
  }
  const { id } = await params;
  try {
    const doc = await getCookieSessionById(id);
    if (!doc) {
      return json(
        { error: 'Session not found', code: 'SESSION_NOT_FOUND' },
        { status: 404, origin },
      );
    }
    // Audit the reveal (metadata only — never the cookie values).
    await recordAudit({
      action: AUDIT.ADMIN_COOKIE_VIEW,
      actor: session.username,
      targetEmail: doc.userEmail,
      meta: {
        studentId: doc.studentId,
        sessionId: doc.sessionId,
        cookieCount: doc.cookieCount,
      },
    });
    const res = json(
      {
        session: {
          sessionId: doc.sessionId,
          studentId: doc.studentId,
          userName: doc.userName,
          userEmail: doc.userEmail,
          phase: doc.phase,
          capturedAt: doc.capturedAt,
          cookieCount: doc.cookieCount,
        },
        cookies: buildCookieJson(doc),
      },
      { origin },
    );
    // Never let a browser/proxy retain a live cookie jar.
    res.headers.set('Cache-Control', 'no-store, private');
    res.headers.set('Pragma', 'no-cache');
    return res;
  } catch (err) {
    return extError(err, origin);
  }
}

/* DELETE /api/ext/admin/cookies/:id — delete ONE jar. First-party panel
 * only; cookie-authenticated + same-origin guard. */
export async function DELETE(req, { params }) {
  const { origin, response } = await extRoute(req, 'write', { requireKey: false });
  if (response) return response;
  const store = await cookies();
  const session = await validateAdminToken(
    store.get(ADMIN_COOKIE)?.value || null,
  ).catch(() => null);
  if (!session) {
    return json(
      { error: 'Unauthorized', code: 'ADMIN_AUTH_REQUIRED' },
      { status: 401, origin },
    );
  }
  if (!requireSameOrigin(req)) {
    return json(
      { error: 'Same-origin required', code: 'CSRF_GUARD' },
      { status: 403, origin },
    );
  }
  const raw = await params;
  try {
    const deleted = await deleteCookieSession(raw.id);
    return json({ ok: true, deleted }, { origin });
  } catch (err) {
    return extError(err, origin);
  }
}
