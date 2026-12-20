-- CreateTable
CREATE TABLE "SessionHandoffTicket" (
    "id" UUID NOT NULL,
    "codeHash" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "userAgent" TEXT,
    "ipAddress" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SessionHandoffTicket_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SessionHandoffTicket_codeHash_key" ON "SessionHandoffTicket"("codeHash");

-- CreateIndex
CREATE INDEX "SessionHandoffTicket_createdAt_idx" ON "SessionHandoffTicket"("createdAt");

-- AddForeignKey
ALTER TABLE "SessionHandoffTicket" ADD CONSTRAINT "SessionHandoffTicket_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
