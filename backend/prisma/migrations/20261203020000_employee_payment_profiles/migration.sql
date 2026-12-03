BEGIN;
CREATE TABLE employee_payment_profiles (
  "employeeId" uuid PRIMARY KEY REFERENCES employees(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  "preferredMethod" varchar(20) NOT NULL,
  "bankName" varchar(120), "accountTitle" varchar(160), "accountNumber" varchar(64), iban varchar(34),
  "belongsTo" varchar(16), "relationshipDescription" varchar(160), note varchar(1000),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  "changedByUserId" uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  "updatedAt" timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT payment_profile_values CHECK (
    ("preferredMethod"='CASH' AND "bankName" IS NULL AND "accountTitle" IS NULL AND "accountNumber" IS NULL AND iban IS NULL AND "belongsTo" IS NULL AND "relationshipDescription" IS NULL)
    OR ("preferredMethod"='BANK_TRANSFER' AND "bankName" IS NOT NULL AND "accountTitle" IS NOT NULL AND length(trim("bankName"))>0 AND length(trim("accountTitle"))>0
      AND (NULLIF("accountNumber",'') IS NOT NULL OR NULLIF(iban,'') IS NOT NULL) AND "belongsTo" IS NOT NULL AND "belongsTo" IN ('SELF','BROTHER','SISTER','SPOUSE','PARENT','OTHER')
      AND ("belongsTo"<>'OTHER' OR ("relationshipDescription" IS NOT NULL AND length(trim("relationshipDescription"))>0)))
  )
);
ALTER TABLE payroll_payments ADD COLUMN destination jsonb;
ALTER TABLE payroll_payments ADD CONSTRAINT payment_destination_bank_only CHECK (destination IS NULL OR (method='BANK_TRANSFER' AND jsonb_typeof(destination)='object'));
-- Existing immutable payroll_payment_guard protects the new snapshot as well.
COMMIT;
