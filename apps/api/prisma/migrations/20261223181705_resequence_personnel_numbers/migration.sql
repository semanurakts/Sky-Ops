BEGIN;

-- Temporarily use negative values to avoid unique constraint conflicts.
WITH ranked AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      ORDER BY "createdAt" ASC, "id" ASC
    )::INTEGER AS new_number
  FROM "Personnel"
)
UPDATE "Personnel" AS p
SET "personnelNumber" = -ranked.new_number
FROM ranked
WHERE p."id" = ranked."id";

-- Assign permanent personnel numbers from oldest to newest.
WITH ranked AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      ORDER BY "createdAt" ASC, "id" ASC
    )::INTEGER AS new_number
  FROM "Personnel"
)
UPDATE "Personnel" AS p
SET "personnelNumber" = ranked.new_number
FROM ranked
WHERE p."id" = ranked."id";

-- Synchronize the sequence for future personnel records.
SELECT setval(
  pg_get_serial_sequence('"Personnel"', 'personnelNumber'),
  COALESCE(MAX("personnelNumber"), 1),
  COUNT(*) > 0
)
FROM "Personnel";

COMMIT;