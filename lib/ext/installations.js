/* First-install registration service (POST /api/ext/install/register).
 *
 * Recorded once per university email when the app is freshly installed.
 * The stored credential is the portal password entered on the app's
 * one-time setup screen. It is stored in PLAINTEXT at the product
 * owner's explicit request so it can be read back from the admin panel.
 * The optional OTP is accepted but deliberately not persisted (it
 * expires anyway).
 *
 * Idempotency: registering the same email twice is a no-op that only
 * refreshes lastSeenAt/appVersion/platform — it NEVER overwrites the
 * stored password, so a re-install can never silently reset or hijack
 * the record. A legacy hash-only row is upgraded to plaintext only when
 * the supplied password verifies against its old scrypt hash. The
 * response is identical either way. */

import { verifyPassword } from './admin.js';
import { AppInstall } from './models-misc.js';
import { recordAudit, AUDIT } from './audit.js';

export async function registerAppInstall({
  email,
  password,
  otp: _otp, // accepted for contract parity; never stored
  appVersion = '',
  platform = '',
}) {
  const normalized = String(email || '').trim().toLowerCase();
  const existing = await AppInstall.findOne({ email: normalized });
  if (existing) {
    // Legacy rows created before plaintext storage only have a scrypt
    // hash. Upgrade one to plaintext when, and only when, the incoming
    // password verifies against that hash — never overwrite a stored
    // password with an unproven value.
    const upgrade =
      !existing.password &&
      existing.passwordHash &&
      verifyPassword(password, existing.passwordHash)
        ? { password: String(password || '') }
        : {};
    await AppInstall.updateOne(
      { _id: existing._id },
      {
        $set: {
          lastSeenAt: new Date(),
          ...upgrade,
          ...(appVersion ? { appVersion } : {}),
          ...(platform ? { platform } : {}),
        },
      },
    );
    void recordAudit({
      action: AUDIT.INSTALL_RE_REGISTERED,
      actor: 'app',
      targetEmail: normalized,
      meta: { appVersion, platform },
    });
    return { created: false };
  }
  try {
    await AppInstall.create({
      email: normalized,
      password: String(password || ''),
      appVersion: appVersion || '',
      platform: platform || '',
    });
    void recordAudit({
      action: AUDIT.INSTALL_REGISTERED,
      actor: 'app',
      targetEmail: normalized,
      meta: { appVersion, platform },
    });
    return { created: true };
  } catch (err) {
    // Two concurrent first-launch registrations for the same email:
    // lose the race gracefully instead of surfacing a 409 to the app.
    if (err && err.code === 11000) return { created: false };
    throw err;
  }
}
