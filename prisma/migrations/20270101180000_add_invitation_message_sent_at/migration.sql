-- Set when the inviter marks the chat message for this invitation as sent.
ALTER TABLE "invitations" ADD COLUMN "message_sent_at" TIMESTAMPTZ(3);
