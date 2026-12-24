ALTER TABLE "invitations"
  ADD COLUMN "is_test" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "voided_at" TIMESTAMPTZ(3);
