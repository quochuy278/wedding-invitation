CREATE TYPE "InvitationType" AS ENUM ('PERSONAL', 'SHARED');

ALTER TABLE "invitations"
  ALTER COLUMN "user_id" DROP NOT NULL,
  ADD COLUMN "type" "InvitationType" NOT NULL DEFAULT 'PERSONAL',
  ADD COLUMN "closed_at" TIMESTAMPTZ(3),
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "invitations_type_user_check" CHECK (
    ("type" = 'PERSONAL' AND "user_id" IS NOT NULL) OR
    ("type" = 'SHARED' AND "user_id" IS NULL)
  );

CREATE UNIQUE INDEX "invitations_shared_address_key"
  ON "invitations"("address_id") WHERE "type" = 'SHARED';

CREATE TABLE "invitation_responses" (
  "id" TEXT NOT NULL,
  "invitation_id" TEXT NOT NULL,
  "response_key_hash" TEXT NOT NULL,
  "guest_count" INTEGER NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "invitation_responses_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "invitation_responses_guest_count_check" CHECK ("guest_count" > 0),
  CONSTRAINT "invitation_responses_invitation_id_fkey" FOREIGN KEY ("invitation_id")
    REFERENCES "invitations"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "invitation_responses_invitation_id_response_key_hash_key"
  ON "invitation_responses"("invitation_id", "response_key_hash");
CREATE INDEX "invitation_responses_invitation_id_created_at_id_idx"
  ON "invitation_responses"("invitation_id", "created_at", "id");
