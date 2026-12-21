-- One password-reset request now issues two proofs that share this expiry:
-- the 6-digit code (typed manually) and a 256-bit single-use link token.
-- Only the SHA-256 hash of the token is stored, like every other secret.
ALTER TABLE "User" ADD COLUMN "passwordResetTokenHash" TEXT;

-- Token lookups go through this index (hash lookup, never a scan).
CREATE INDEX "User_passwordResetTokenHash_idx" ON "User"("passwordResetTokenHash");
