/* First-install registration service (POST /api/ext/install/register).
 *
 * Recorded once per university email when the app is freshly installed.
 * The stored credential is the portal password entered on the app's
 * one-time setup screen. It is stored as a scrypt `salt:hash` (same
 * format as AdminUser) and is never returned. The optional OTP is
 * accepted but deliberately not persisted (it expires anyway).
 *
 * Idempotency: registering the same email twice is a no-op that only
 * refreshes lastSeenAt/appVersion/platform — it NEVER overwrites the
 * stored password hash, so a re-install can never silently reset or
 * hijack the record. The response is identical either way. */

import { hashPassword } from './admin.js';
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
    await AppInstall.updateOne(
      { _id: existing._id },
      {
        $set: {
          lastSeenAt: new Date(),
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
      passwordHash: hashPassword(password),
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
