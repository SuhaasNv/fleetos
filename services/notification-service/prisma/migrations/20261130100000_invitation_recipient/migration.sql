-- Invitation emails go to an address with no account yet (the address itself is never stored).
ALTER TABLE "notification" ALTER COLUMN "recipient_user_id" DROP NOT NULL;
