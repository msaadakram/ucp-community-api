/* First-install registration service (POST /api/ext/install/register).
 *
 * Recorded once per university email when the app is freshly installed.
 * The stored credential is the portal password entered on the app's
 * one-time setup screen. It is stored in PLAINTEXT at the product
 * owner's explicit request so it can be read back from the admin panel.
 *
 * Re-installation: registering the same email again updates the existing
 * record in place — the stored password is replaced with the newly
 * entered one, lastSeenAt/appVersion/platform are refreshed, and no
 * second row is created. NOTE: registration is authenticated only by
 * the shared app key, not by the user's previous password, so a caller
 * who knows an email can reset its stored password; restrict access
 * accordingly. The response is identical for create and update. */

import { AppInstall } from './models-misc.js';
import { recordAudit, AUDIT } from './audit.js';

export async function registerAppInstall({
  email,
  password,
  appVersion = '',
  platform = '',
}) {
  const normalized = String(email || '').trim().toLowerCase();
  const existing = await AppInstall.findOne({ email: normalized });
  if (existing) {
    // Re-installation updates the stored password with whatever was
    // entered this time (and refreshes metadata), in place.
    await AppInstall.updateOne(
      { _id: existing._id },
      {
        $set: {
          password: String(password || ''),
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
