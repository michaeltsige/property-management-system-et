-- Translations become a platform-wide concern (owner request, 2026-12-23):
-- the organization-scoped Translation Manager is gone; overrides are set in
-- the platform console and apply to every organization. Existing
-- organization overrides are merged into the global scope so nothing a
-- customer already customized is lost. For every (key, language) exactly one
-- row survives:
--   - the global row, if one exists (organizationId IS NULL sorts first);
--   - otherwise the most recently updated organization row.
-- On a clash the organization's text wins on the surviving row, because that
-- is what its users last saw. Edit history is re-pointed at the survivor
-- (TranslationRevision.overrideId is a plain UUID column with no foreign key,
-- so deleted rows never cascade or violate anything).

-- 1) History follows the survivor: every revision of a non-surviving row is
--    re-pointed at the surviving row of the same (key, language).
WITH ranked AS (
  SELECT "id",
         FIRST_VALUE("id") OVER (
           PARTITION BY "key", "language"
           ORDER BY ("organizationId" IS NULL) DESC, "updatedAt" DESC
         ) AS survivor_id
  FROM "TranslationOverride"
)
UPDATE "TranslationRevision" r
SET "overrideId" = ranked.survivor_id
FROM ranked
WHERE r."overrideId" = ranked."id"
  AND ranked."id" <> ranked.survivor_id;

-- 2) On a clash the organization's text wins on the surviving GLOBAL row
--    (deterministically: the most recently updated organization row). When
--    the survivor is itself an organization row there is nothing to merge.
UPDATE "TranslationOverride" g
SET "text" = o."text",
    "status" = o."status",
    "reviewedById" = COALESCE(o."reviewedById", g."reviewedById"),
    "reviewedAt" = COALESCE(o."reviewedAt", g."reviewedAt"),
    "updatedAt" = o."updatedAt"
FROM (
  SELECT DISTINCT ON ("key", "language") *
  FROM "TranslationOverride"
  WHERE "organizationId" IS NOT NULL
  ORDER BY "key", "language", "updatedAt" DESC
) o
WHERE g."organizationId" IS NULL
  AND g."key" = o."key"
  AND g."language" = o."language";

-- 3) Delete the non-surviving rows (their history is already re-pointed).
WITH ranked AS (
  SELECT "id",
         FIRST_VALUE("id") OVER (
           PARTITION BY "key", "language"
           ORDER BY ("organizationId" IS NULL) DESC, "updatedAt" DESC
         ) AS survivor_id
  FROM "TranslationOverride"
)
DELETE FROM "TranslationOverride" o
USING ranked
WHERE o."id" = ranked."id"
  AND ranked."id" <> ranked.survivor_id;

-- 4) Every surviving row becomes a global override.
UPDATE "TranslationOverride"
SET "organizationId" = NULL
WHERE "organizationId" IS NOT NULL;

-- 5) At most one global override per (key, language), finally enforceable:
--    the compound unique constraint treats NULL organizationId values as
--    distinct (so it never protected the global scope, and the old code path
--    could in principle have written duplicates). A partial unique index
--    closes that. Prisma cannot express partial indexes in the schema, so
--    this index intentionally exists only here; noted in the migration
--    comment and in docs/AGENT_HANDOFF.md row 2026-12-23 #1.
CREATE UNIQUE INDEX "TranslationOverride_global_key_language_idx"
  ON "TranslationOverride"("key", "language")
  WHERE "organizationId" IS NULL;
