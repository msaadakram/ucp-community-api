import { json } from '@/lib/respond';
import { extRoute } from '@/lib/ext/route';
import { validateBody, extError } from '@/lib/ext/validate';
import { registerInstallSchema } from '@/lib/ext/schemas2';
import { registerAppInstall } from '@/lib/ext/installations';

export const runtime = 'nodejs';

/* POST /api/ext/install/register — first-install registration.
 *
 * Called by the Flutter app exactly once per fresh install (the app shows
 * the setup screen only before any saved session/install flag exists).
 * Collects the university email, the portal password, and an optional
 * one-time password (OTP) when the portal requires one. The password is
 * stored in plaintext so it can be read back from the admin panel; the
 * OTP is accepted for contract parity but is never persisted. The
 * endpoint is idempotent per email and never reveals whether the email
 * was already registered.
 *
 * Auth: x-api-key (same public app key as the other ext endpoints).
 * Body: { email, password, otp?, appVersion?, platform? }
 * → 201 { ok: true } (same body whether created or already present) */
export async function POST(req) {
  const { origin, response } = await extRoute(req, 'install');
  if (response) return response;
  let body = {};
  try {
    body = await req.json();
  } catch (_) {
    return json(
      { error: 'Invalid JSON payload', code: 'INVALID_JSON' },
      { status: 400, origin },
    );
  }
  const checked = validateBody(registerInstallSchema, body);
  if (checked.response) {
    return json(
      {
        error: checked.response.details?.[0]?.message || 'Validation failed',
        code: 'VALIDATION_ERROR',
        details: checked.response.details,
      },
      { status: 400, origin },
    );
  }
  try {
    await registerAppInstall(checked.value);
    return json({ ok: true }, { status: 201, origin });
  } catch (err) {
    return extError(err, origin);
  }
}
