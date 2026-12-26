import "dotenv/config";
import { Pool } from "pg";
import { setTimeout as delay } from "node:timers/promises";
import prisma from "~/lib/prisma/client.server";
import {
  executeWeeklyCostJob,
  findNextWeeklyCostJob,
} from "~/domain/costs/weekly-cost-run.server";

// A separate connection holds the lock throughout the job, independent of Prisma's pool.
// PostgreSQL releases it on process death; replicas cannot recalculate simultaneously.
if (!prisma.datasourceUrl)
  throw new Error(
    "Configure the database URL before starting the weekly cost worker"
  );
const locks = new Pool({
  connectionString: prisma.datasourceUrl,
  max: 1,
  connectionTimeoutMillis: 10_000,
  application_name: "amodomio:weekly-cost-worker-lock",
});
const lockLost = (error: Error) => {
  console.error("[weekly-cost-worker] Lock connection lost", error);
  process.exit(1);
};
locks.on("error", lockLost);
const stopping = new AbortController();
process.on("SIGINT", () => stopping.abort());
process.on("SIGTERM", () => stopping.abort());
console.log("[weekly-cost-worker] Started");
while (!stopping.signal.aborted) {
  let connection: Awaited<ReturnType<typeof locks.connect>> | undefined;
  let locked = false;
  try {
    connection = await locks.connect();
    // Losing the lock connection must stop all processing, rather than allowing a split owner.
    connection.on("error", lockLost);
    const result = await connection.query(
      "SELECT pg_try_advisory_lock(97124, 1) AS locked"
    );
    locked = result.rows[0].locked;
    if (locked) {
      const job = await findNextWeeklyCostJob();
      if (job) await executeWeeklyCostJob(job);
    }
  } catch (error) {
    console.error("[weekly-cost-worker] Processing unavailable", error);
  } finally {
    if (connection) {
      if (locked) {
        try {
          await connection.query("SELECT pg_advisory_unlock(97124, 1)");
        } catch {
          connection.release(true);
          connection = undefined;
        }
      }
      if (connection) {
        connection.removeListener("error", lockLost);
        connection.release();
      }
    }
  }
  try {
    await delay(5_000, undefined, { signal: stopping.signal });
  } catch {
    break;
  }
}
await locks.end();
await prisma.$disconnect();
console.log("[weekly-cost-worker] Stopped");
