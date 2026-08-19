import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { MongoClient } from "mongodb";
import Redis from "ioredis";
import { cleanupPostgres, cleanupMongo, cleanupRedis } from "./fixtures/cleanup";
import { findOrCreateE2ESuperAdmin } from "./fixtures/seed";

function createPrisma() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");

  const pool = new pg.Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 5000,
  });
  const adapter = new PrismaPg(pool);
  return new PrismaClient({ adapter });
}

async function createMongoClient(): Promise<MongoClient> {
  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error("MONGO_URI is not set");

  const client = new MongoClient(uri, {
    connectTimeoutMS: 5000,
    serverSelectionTimeoutMS: 5000,
  });
  await client.connect();
  return client;
}

function createRedis(): Redis {
  return new Redis({
    host: process.env.REDIS_HOST || "localhost",
    port: parseInt(process.env.REDIS_PORT || "6379", 10),
    password: process.env.REDIS_PASSWORD,
    maxRetriesPerRequest: 2,
    enableOfflineQueue: false,
  });
}

async function globalSetup(): Promise<void> {
  const prisma = createPrisma();
  let mongoClient: MongoClient | undefined;
  let redis: Redis | undefined;

  try {
    mongoClient = await createMongoClient();
  } catch {
    console.warn("⚠️ MongoDB not available for E2E cleanup");
  }

  try {
    redis = createRedis();
    await redis.ping();
  } catch {
    console.warn("⚠️ Redis not available for E2E cleanup");
    if (redis) {
      redis.disconnect();
      redis = undefined;
    }
  }

  try {
    // Scoped cleanup before the suite runs
    await cleanupPostgres(prisma);
    if (mongoClient) await cleanupMongo(mongoClient);
    if (redis) await cleanupRedis(redis);

    // Ensure base E2E super-admin exists
    await findOrCreateE2ESuperAdmin(prisma);
  } finally {
    await prisma.$disconnect();
    if (mongoClient) await mongoClient.close();
    if (redis) await redis.quit();
  }
}

export default globalSetup;
