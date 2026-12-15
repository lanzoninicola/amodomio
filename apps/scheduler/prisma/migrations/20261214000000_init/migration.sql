CREATE TABLE "User" ("id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, "username" TEXT NOT NULL, "passwordHash" TEXT NOT NULL);
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");
CREATE TABLE "Session" ("id" TEXT NOT NULL PRIMARY KEY, "userId" INTEGER NOT NULL, "expiresAt" DATETIME NOT NULL, CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE);
CREATE TABLE "Job" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "enabled" BOOLEAN NOT NULL DEFAULT true, "config" TEXT NOT NULL, "nextRunAt" DATETIME, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL);
CREATE INDEX "Job_enabled_nextRunAt_idx" ON "Job"("enabled", "nextRunAt");
CREATE TABLE "JobExecution" ("id" TEXT NOT NULL PRIMARY KEY, "jobId" TEXT NOT NULL, "scheduledAt" DATETIME, "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "finishedAt" DATETIME, "trigger" TEXT NOT NULL, "status" TEXT NOT NULL, "attempt" INTEGER NOT NULL DEFAULT 1, "httpStatus" INTEGER, "durationMs" INTEGER, "responseBody" TEXT, "error" TEXT, CONSTRAINT "JobExecution_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE CASCADE ON UPDATE CASCADE);
CREATE INDEX "JobExecution_jobId_startedAt_idx" ON "JobExecution"("jobId", "startedAt");
CREATE INDEX "JobExecution_startedAt_idx" ON "JobExecution"("startedAt");
