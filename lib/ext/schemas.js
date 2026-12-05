/* Extension Joi schemas, part 1: grades + cookies.
 * Verbatim port of extention-server/validators/*.js (CJS -> ESM). */

import Joi from 'joi';

const assessmentSchema = Joi.object({
  name: Joi.string().trim().required(),
  totalMarks: Joi.number().min(0).required(),
  obtainedMarks: Joi.number().min(0).required(),
  percentage: Joi.number().min(0).max(100).required(),
  weightage: Joi.number().min(0).max(100).required(),
  classAverage: Joi.number().min(0).allow(null).optional(),
});

export const saveGradesSchema = Joi.object({
  studentID: Joi.string().trim().allow('').optional().default('unknown'),
  studentName: Joi.string().trim().allow('').optional().default(''),
  studentImage: Joi.string().allow('').optional().default(''),
  privacyMode: Joi.boolean().optional().default(false),
  hideName: Joi.boolean().optional().default(false),
  hidePhoto: Joi.boolean().optional().default(false),
  courseName: Joi.string().trim().min(1).required().messages({
    'string.empty': 'courseName is required',
    'any.required': 'courseName is required',
  }),
  courseCode: Joi.string().trim().allow('').optional().default(''),
  assessments: Joi.array().items(assessmentSchema).optional().default([]),
  classAverage: Joi.number().min(0).allow(null).optional(),
  overallPercentage: Joi.number().min(0).max(100).required().messages({
    'any.required': 'overallPercentage is required',
  }),
  grade: Joi.string().trim().min(1).required().messages({
    'string.empty': 'grade is required',
    'any.required': 'grade is required',
  }),
}).options({ stripUnknown: true });

export const leaderboardQuerySchema = Joi.object({
  courseName: Joi.string().trim().min(1).required().messages({
    'string.empty': 'courseName query parameter is required',
    'any.required': 'courseName query parameter is required',
  }),
  studentId: Joi.string().trim().allow('').optional(),
  // Course/section code (e.g. "AR221"): keeps a course's theory and lab
  // sections on separate rosters even when they share a course name.
  courseCode: Joi.string().trim().allow('').optional(),
  // Which client asked. The extension's credits are its own currency;
  // the app is free (app-first), so it never spends them.
  source: Joi.string().trim().lowercase().valid('app', 'extension').optional(),
});

const cookieEntrySchema = Joi.object({
  name: Joi.string().required(),
  value: Joi.string().allow('').required(),
  domain: Joi.string().required(),
  /// Full Chrome cookie shape: hostOnly/session/partitionKey/firstPartyDomain
  /// are captured so the vault can render the SAME JSON a browser exports
  /// (the admin "real cookies" page depends on this fidelity).
  hostOnly: Joi.boolean().default(false),
  path: Joi.string().default('/'),
  secure: Joi.boolean().default(false),
  httpOnly: Joi.boolean().default(false),
  sameSite: Joi.string()
    .allow('', 'no_restriction', 'none', 'lax', 'strict', 'unspecified')
    .default('unspecified'),
  session: Joi.boolean().default(false),
  firstPartyDomain: Joi.string().allow('').default(''),
  partitionKey: Joi.object().allow(null).unknown(true).default(null),
  expirationDate: Joi.number().allow(null).default(null),
  storeId: Joi.string().allow(null, '').default(null),
});

export const saveCookiesSchema = Joi.object({
  sessionId: Joi.string().trim().min(8).max(128).required(),
  /// The student whose jar this is — REQUIRED. One jar per student is
  /// kept (a new save deletes the previous one).
  studentId: Joi.string().trim().min(2).max(40).required(),
  source: Joi.string().trim().default('microsoft_oauth'),
  phase: Joi.string().valid('oauth_start', 'oauth_complete', 'app_session').required(),
  /// Explicit consent signal for storing the jar. Clients must send
  /// consent: true — anything else is refused with 428.
  consent: Joi.boolean().valid(true).required(),
  triggerUrl: Joi.string().uri().required(),
  domains: Joi.array().items(Joi.string()).default([]),
  cookies: Joi.array().items(cookieEntrySchema).min(1).required(),
  userAgent: Joi.string().allow('', null).default(null),
  metadata: Joi.object({
    tabId: Joi.number().allow(null).default(null),
    oauthClientId: Joi.string().allow('', null).default(null),
    redirectUri: Joi.string().allow('', null).default(null),
    extensionVersion: Joi.string().allow('', null).default(null),
  }).default({}),
});
