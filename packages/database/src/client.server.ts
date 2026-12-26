import { Prisma, PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { attachDatabasePool } from "@vercel/functions";

const env = process.env.NODE_ENV || "production";
const prismaDatasourceUrl = process.env?.PRISMA_DB_URL;
const prismaDevDatasourceUrl = process.env?.PRISMA_DB_DEV_URL;

const datasourceUrl =
  env === "development"
    ? prismaDevDatasourceUrl ?? prismaDatasourceUrl
    : prismaDatasourceUrl;

class AMMPrismaClient<
  T extends Prisma.PrismaClientOptions = Prisma.PrismaClientOptions
> extends PrismaClient {
  datasourceUrl: string | undefined;

  dbName: string | undefined;

  constructor(optionsArg?: Prisma.Subset<T, Prisma.PrismaClientOptions>) {
    super(optionsArg);

    this.datasourceUrl = datasourceUrl;

    if (datasourceUrl) {
      const match = datasourceUrl.match(/\/([^\/?]+)(?:\?|$)/);

      if (match) {
        this.dbName = match[1];
      }
    }
  }
}

const globalForPrisma = globalThis as typeof globalThis & {
  ammPrismaClient?: AMMPrismaClient;
};

function createPrismaClient() {
  const isVercel = process.env.VERCEL === "1";
  const pool = datasourceUrl
    ? new Pool({
        connectionString: datasourceUrl,
        max: isVercel ? 2 : 5,
        idleTimeoutMillis: isVercel ? 5_000 : 30_000,
        connectionTimeoutMillis: 10_000,
        application_name: `amodomio:${isVercel ? "vercel" : "local"}:${env}`,
      })
    : undefined;
  if (pool && isVercel) attachDatabasePool(pool);
  const adapter = pool
    ? new PrismaPg(pool, { disposeExternalPool: true })
    : undefined;

  return new AMMPrismaClient({ adapter });
}

// Keep one client/pool per process, including production module reloads.
const prismaClient = globalForPrisma.ammPrismaClient ?? createPrismaClient();

globalForPrisma.ammPrismaClient = prismaClient;

export default prismaClient;
