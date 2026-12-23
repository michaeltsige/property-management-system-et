/**
 * Runtime translation feed.
 *
 * GET /translations is the feed every staff session polls to learn the text
 * it should render: for each key, the platform-wide override if one exists
 * (since 2026-12-23 overrides are platform-wide — set in the platform
 * console, applied to every organization), otherwise the shipped catalog.
 * GET /translations/lint reports catalog health (used by the admin screen
 * and CI).
 *
 * All override MANAGEMENT (create / update / revert / import / export /
 * history) lives behind the platform console at /platform/translations/*
 * (routes/platform.ts) — organization admins no longer have any translation
 * write surface, which is the owner's requested model: one set of
 * translations for the whole project.
 */

import { Router } from 'express';
import { z } from 'zod';

import { lintCatalogs, translationManagerRows, type TranslationStatus } from '@pms/i18n';
import type { LanguageCode } from '@pms/calendar';

import { str } from '../lib/query.js';
import { getPrisma } from '../lib/prisma.js';
import { organizationIdOf, requireAuth } from '../middleware/context.js';
import { requirePermission } from '../middleware/rbac.js';
import { validate } from '../middleware/validate.js';

export const translationsRouter = Router();
translationsRouter.use(requireAuth);

const languageQuery = z.object({ language: z.enum(['en', 'am', 'om', 'ti']).default('en') });

/** All platform-wide overrides (organizationId IS NULL — the only scope there is). */
async function loadGlobalOverrides() {
  const rows = await getPrisma().translationOverride.findMany({ where: { organizationId: null } });
  return rows.map((row) => ({
    key: row.key,
    language: row.language as LanguageCode,
    text: row.text,
    organizationId: row.organizationId as string | null,
    status: row.status as TranslationStatus,
  }));
}

/**
 * Every key with English, the text users currently see, and where that text
 * came from. The caller's organizationId only tunes the source label the
 * resolver produces; the overrides themselves are the platform-wide rows.
 */
translationsRouter.get(
  '/',
  requirePermission('translations.read'),
  validate({ query: languageQuery }),
  async (req, res, next) => {
    try {
      const organizationId = organizationIdOf(req);
      const overrides = await loadGlobalOverrides();
      const language = (str(req.query.language) ?? 'en') as LanguageCode;
      const rows = translationManagerRows(language, { organizationId, overrides });
      res.json({ rows, coverage: lintCatalogs().coverage });
    } catch (error) {
      next(error);
    }
  },
);

/** Catalog health, used by the admin screen and by CI. */
translationsRouter.get('/lint', requirePermission('translations.read'), (_req, res) => {
  res.json(lintCatalogs());
});
