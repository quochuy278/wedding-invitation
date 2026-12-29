-- Guests can be invited by link alone. Administrators still sign in with an email.
ALTER TABLE "users"
  ALTER COLUMN "email" DROP NOT NULL,
  ADD CONSTRAINT "users_admin_email_check" CHECK ("level" <> 0 OR "email" IS NOT NULL);
