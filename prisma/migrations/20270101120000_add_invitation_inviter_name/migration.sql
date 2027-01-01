-- Optional: an empty value keeps the invitation in the couple's own name.
ALTER TABLE "invitations" ADD COLUMN "inviter_name" TEXT;
