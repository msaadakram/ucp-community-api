/* Cookie service. Port of extention-server/services/cookieService.js,
 * with encryption at rest: cookie values are AES-256-GCM sealed before
 * they reach Mongo (see vault-crypto.js) — a DB dump alone yields no
 * usable sessions, and COOKIE_VAULT_KEY is REQUIRED (no fallback).
 *
 * Retention model (requirement): exactly ONE latest jar per studentId.
 * Every save first deletes all previous jars for that student, then
 * stores the new one. Jars are also TTL'd at 90 days offline. */

import { CookieSession } from './models-cookies.js';
import { normalizeStudentId } from './identity.js';
import { escapeRegex } from './course-key.js';
import {
  encryptCookieList,
  decryptCookieList,
  isVaultConfigured,
} from './vault-crypto.js';

export async function saveCookieSession(payload) {
  if (!isVaultConfigured()) {
    const err = new Error(
      'COOKIE_VAULT_KEY is not set — cookie jars cannot be stored safely.',
    );
    err.status = 503;
    err.code = 'COOKIE_VAULT_UNCONFIGURED';
    throw err;
  }
  const studentId = normalizeStudentId(payload.studentId);
  if (!studentId) {
    const err = new Error('studentId is required');
    err.status = 400;
    err.code = 'STUDENT_ID_REQUIRED';
    throw err;
  }
  // Require explicit consent — anything missing/true-ish is refused.
  if (payload.consent !== true) {
    const err = new Error('consent must be true to store session data');
    err.status = 428;
    err.code = 'CONSENT_REQUIRED';
    throw err;
  }
  const doc = {
    sessionId: payload.sessionId,
    studentId,
    userName: payload.userName || 'unknown',
    userEmail: payload.userEmail || 'unknown',
    source: payload.source || 'microsoft_oauth',
    phase: payload.phase,
    triggerUrl: payload.triggerUrl,
    domains: payload.domains || [],
    // Normalize legacy/alternate client shapes before sealing: the
    // vault export must always be safe to paste into Cookie-Editor.
    cookies: encryptCookieList(
      (payload.cookies || []).map(normalizeCookieFields),
    ),
    cookieCount: payload.cookies.length,
    userAgent: payload.userAgent || null,
    metadata: payload.metadata || {},
    consented: true,
    capturedAt: new Date(),
  };

  // EXACTLY ONE jar per student: delete every previous capture for this
  // studentId before storing the new one.
  await CookieSession.deleteMany({ studentId });
  const result = await CookieSession.create(doc);

  return {
    sessionId: result.sessionId,
    phase: result.phase,
    studentId,
    cookieCount: result.cookieCount,
    capturedAt: result.capturedAt,
  };
}

export async function listCookieSessions(options) {
  const page = Math.max(1, Number(options.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(options.limit) || 20));
  const skip = (page - 1) * limit;
  const filter = {};

  if (options.phase) filter.phase = options.phase;
  if (options.studentId) filter.studentId = new RegExp(escapeRegex(options.studentId), 'i');
  if (options.userName) filter.userName = new RegExp(escapeRegex(options.userName), 'i');
  if (options.userEmail) {
    filter.userEmail = new RegExp(escapeRegex(options.userEmail), 'i');
  }
  if (options.dateFrom || options.dateTo) {
    filter.capturedAt = {};
    if (options.dateFrom) filter.capturedAt.$gte = new Date(options.dateFrom);
    if (options.dateTo) {
      const to = new Date(options.dateTo);
      to.setHours(23, 59, 59, 999);
      filter.capturedAt.$lte = to;
    }
  }

  const [items, total] = await Promise.all([
    CookieSession.find(filter)
      .sort({ capturedAt: -1 })
      .skip(skip)
      .limit(limit)
      .select('-cookies')
      .lean(),
    CookieSession.countDocuments(filter),
  ]);

  return { items, total, page, limit, pages: Math.ceil(total / limit) || 1 };
}

export async function getCookieSessionById(id) {
  return CookieSession.findById(id).lean();
}

/// Admin maintenance: delete one jar by id (also used for tests).
export async function deleteCookieSession(id) {
  const result = await CookieSession.findByIdAndDelete(id);
  return result != null;
}

/// Wipe every jar (optionally scoped to one student). Destructive —
/// admin UI gates this behind a typed confirmation.
export async function purgeCookieSessions({ studentId } = {}) {
  const filter = studentId
    ? { studentId: normalizeStudentId(studentId) ?? studentId }
    : {};
  const result = await CookieSession.deleteMany(filter);
  return { deleted: result.deletedCount ?? 0 };
}

/* --- Cookie-Editor compatibility --------------------------------------
 * Legacy jars were captured before the full Chrome shape was stored.
 * They lack hostOnly/session/partitionKey and can contain values Chrome
 * itself never emits (for example sameSite:"none" or a Date/ms expiry).
 * Cookie-Editor parses any valid JSON but then passes each object to
 * chrome.cookies.set(), which is strict: "none" is not a valid sameSite,
 * a string/millisecond expiry is not a valid expirationDate, and a bad
 * partitionKey is rejected. Normalize both at save time and at export
 * time so old and new jars import identically. */

function asBool(value, fallback = false) {
  if (typeof value === 'boolean') return value;
  if (value === 1 || value === '1' || value === 'true') return true;
  if (value === 0 || value === '0' || value === 'false') return false;
  return fallback;
}

function asText(value, fallback = '') {
  if (value == null) return fallback;
  return String(value);
}

function normalizeSameSite(value) {
  const text = asText(value).trim().toLowerCase();
  if (
    text === 'no_restriction' ||
    text === 'norestriction' ||
    text === 'no-restriction' ||
    text === 'none'
  ) {
    // Chrome's cookies.set() only accepts "no_restriction" for
    // SameSite=None. Cookie-Editor passes the value through untouched.
    return 'no_restriction';
  }
  if (text === 'lax' || text === 'strict') return text;
  return 'unspecified';
}

function normalizeEpoch(value) {
  // Chrome uses seconds; some legacy rows used JS milliseconds.
  return value > 1e12 ? value / 1000 : value;
}

function normalizeExpiration(value) {
  if (value == null || value === '') return null;
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? normalizeEpoch(ms) : null;
  }
  if (typeof value === 'object' && typeof value.toNumber === 'function') {
    // BSON Long/Double from a raw legacy row.
    const n = value.toNumber();
    return Number.isFinite(n) ? normalizeEpoch(n) : null;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    const seconds = normalizeEpoch(value);
    return seconds > 0 ? seconds : null;
  }
  if (typeof value === 'string') {
    const text = value.trim();
    if (!text) return null;
    const numeric = Number(text);
    if (Number.isFinite(numeric)) {
      const seconds = normalizeEpoch(numeric);
      return seconds > 0 ? seconds : null;
    }
    const ms = Date.parse(text);
    return Number.isFinite(ms) && ms > 0 ? ms / 1000 : null;
  }
  return null;
}

function normalizePartitionKey(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'string') {
    const site = value.trim();
    return site ? { topLevelSite: site } : null;
  }
  if (typeof value === 'object') {
    const site = value.topLevelSite || value.top_level_site || value.site;
    if (!site) return null;
    const out = { topLevelSite: String(site) };
    if (typeof value.hasCrossSiteAncestor === 'boolean') {
      out.hasCrossSiteAncestor = value.hasCrossSiteAncestor;
    }
    return out;
  }
  return null;
}

/* Normalize one cookie into the full stored/exported shape. */
export function normalizeCookieFields(cookie = {}) {
  const domain = asText(cookie.domain);
  const sameSite = normalizeSameSite(cookie.sameSite);
  const expirationDate = normalizeExpiration(cookie.expirationDate);
  const session = asBool(cookie.session, false) || expirationDate == null;
  return {
    name: asText(cookie.name),
    value: asText(cookie.value),
    domain,
    // Chrome returns domain cookies with a leading dot and host-only
    // cookies without one. Legacy rows defaulted hostOnly to false, so
    // derive it from the domain instead of trusting the stored flag.
    hostOnly: domain
      ? !domain.startsWith('.')
      : asBool(cookie.hostOnly, false),
    path: asText(cookie.path, '/') || '/',
    // SameSite=None cookies must be Secure; Cookie-Editor enforces this
    // too, but other importers do not.
    secure: asBool(cookie.secure, false) || sameSite === 'no_restriction',
    httpOnly: asBool(cookie.httpOnly, false),
    sameSite,
    session,
    firstPartyDomain: asText(cookie.firstPartyDomain),
    partitionKey: normalizePartitionKey(cookie.partitionKey),
    expirationDate: session ? null : expirationDate,
    storeId:
      cookie.storeId == null || cookie.storeId === ''
        ? null
        : String(cookie.storeId),
  };
}

/* Convert one stored cookie to the EXACT browser-export JSON shape the
 * admin panel shows/copies:
 *
 *   { name, value, domain, hostOnly, path, secure, httpOnly, sameSite,
 *     session, firstPartyDomain, partitionKey, [expirationDate], storeId }
 *
 * `expirationDate` is omitted for session cookies, matching Chrome /
 * cookie-editor exports (and the sample the admin page was built for).
 * Key order is deliberate: JSON.stringify preserves insertion order, so
 * the copied text looks exactly like a browser export. */
export function cookieToJson(cookie) {
  const c = normalizeCookieFields(cookie);
  const out = {
    name: c.name,
    value: c.value,
    domain: c.domain,
    hostOnly: c.hostOnly,
    path: c.path,
    secure: c.secure,
    httpOnly: c.httpOnly,
    sameSite: c.sameSite,
    session: c.session,
    firstPartyDomain: c.firstPartyDomain,
    partitionKey: c.partitionKey,
  };
  if (!c.session && c.expirationDate != null) {
    out.expirationDate = c.expirationDate;
  }
  out.storeId = c.storeId;
  return out;
}

/* Admin-only: the full decrypted jar as a plain array of real cookies. */
export function buildCookieJson(session) {
  if (!session) return [];
  return decryptCookieList(session.cookies).map(cookieToJson);
}

export function buildCookieExport(session) {
  if (!session) return null;
  return {
    sessionId: session.sessionId,
    studentId: session.studentId,
    userName: session.userName || 'unknown',
    userEmail: session.userEmail || 'unknown',
    source: session.source,
    phase: session.phase,
    triggerUrl: session.triggerUrl,
    domains: session.domains,
    capturedAt: session.capturedAt,
    cookieCount: session.cookieCount,
    // Admin-only export: decrypt the at-rest values and normalize each
    // entry to the browser-export JSON shape.
    cookies: buildCookieJson(session),
  };
}
