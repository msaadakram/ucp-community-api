import { json } from '@/lib/respond';
import { cookies } from 'next/headers';
import Joi from 'joi';
import { validateAdminToken, verifyPassword } from '@/lib/ext/admin';
import { AppInstall } from '@/lib/ext/models-misc';
import { validateBody, extEnvelope, extError } from '@/lib/ext/validate';
import { extRoute, requireSameOrigin } from '@/lib/ext/route';
import { ADMIN_COOKIE } from '@/lib/ext/admin-cookie';
import { recordAudit, AUDIT } from '@/lib/ext/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const checkSchema = Joi.object({
  email: Joi.string().trim().lowercase().max(254).required(),
  password: Joi.string().min(1).max(200).required(),
});

/* POST /api/ext/admin/install-check-password — admin-only verification.
 *
 * Passwords are now stored in plaintext, so this endpoint simply compares
 * the candidate against the stored value and returns a boolean. Legacy
 * rows that only have a scrypt salt:hash fall back to hash verification.
 * Never returns the password or hash. Cookie-authenticated + same-origin
 * guarded, like the other admin mutations. */

export async function POST(req) {
  const { origin, response } = await extRoute(req, 'write', {
    requireKey: false,
  });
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
  let body = {};
  try {
    body = await req.json();
  } catch (_) {
    return json(
      { error: 'Invalid JSON payload', code: 'INVALID_JSON' },
      { status: 400, origin },
    );
  }
  const checked = validateBody(checkSchema, body);
  if (checked.response) return extEnvelope(checked.response, origin);
  try {
    const doc = await AppInstall.findOne({ email: checked.value.email });
    if (!doc) {
      return json(
        { error: 'Registration not found', code: 'INSTALL_NOT_FOUND' },
        { status: 404, origin },
      );
    }
    const matched = doc.password
      ? doc.password === checked.value.password
      : verifyPassword(checked.value.password, doc.passwordHash);
    // Audit: record WHO checked WHICH email and the outcome — never the password.
    void recordAudit({
      action: AUDIT.ADMIN_PASSWORD_CHECK,
      actor: session.username || 'admin',
      targetEmail: checked.value.email,
      meta: { matched },
    });
    return json({ matched }, { origin });
  } catch (err) {
    return extError(err, origin);
  }
}
