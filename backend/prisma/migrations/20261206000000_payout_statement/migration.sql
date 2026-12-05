CREATE TABLE "PayoutStatement" (
  "id" TEXT NOT NULL,
  "data" JSONB NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PayoutStatement_pkey" PRIMARY KEY ("id")
);
