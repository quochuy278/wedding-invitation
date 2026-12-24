BEGIN;

-- A voided invitation no longer blocks a new one for the same guest and venue.
CREATE UNIQUE INDEX "invitations_unvoided_user_address_key"
  ON "invitations"("user_id", "address_id") WHERE "voided_at" IS NULL;

DROP INDEX "invitations_user_id_address_id_key";

COMMIT;
