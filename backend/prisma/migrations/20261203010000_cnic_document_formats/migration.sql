BEGIN;
-- Preserve existing PNG/TXT records and invariants. New formats are private CNIC copies only.
ALTER TABLE employee_documents DROP CONSTRAINT document_values;
ALTER TABLE employee_documents ADD CONSTRAINT document_values CHECK (
  "byteLength" BETWEEN 1 AND 5242880
  AND length(trim(title)) > 0
  AND "replacesId" IS DISTINCT FROM id
  AND (
    "mediaType" IN ('text/plain', 'image/png')
    OR (
      "mediaType" IN ('image/jpeg', 'application/pdf')
      AND "ownerVisible" = false
      AND title ~* ('^CNIC[[:space:]]*(' || chr(8212) || '|-)[[:space:]]*(Front|Back)$')
    )
  )
);
COMMIT;
