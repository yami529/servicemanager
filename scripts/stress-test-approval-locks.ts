/**
 * Stress test: batch DataLoader vs N serial per-entity lock queries.
 *
 * Run: npx tsx scripts/stress-test-approval-locks.ts
 *
 * Prerequisites: Redis running, MongoDB running, at least some pending approval_requests in DB.
 * Set SEED_COUNT=100 to auto-seed fake locks into Redis for the test.
 */
import "dotenv/config";
import Redis from "ioredis";
import { MongoClient } from "mongodb";

const REDIS_HOST = process.env.REDIS_HOST || "localhost";
const REDIS_PORT = parseInt(process.env.REDIS_PORT || "6379");
const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI || "mongodb://localhost:27017";
const MONGO_DB = new URL(MONGO_URI).pathname.replace(/^\//, "") || "audit_logs";
const SEED_COUNT = parseInt(process.env.SEED_COUNT || "100");
const LOCK_PREFIX = "approval:lock:";

async function seed(redis: Redis, count: number): Promise<string[]> {
  const ids: string[] = [];
  const pipeline = redis.pipeline();
  for (let i = 0; i < count; i++) {
    const id = `stress-test-${i}`;
    ids.push(id);
    const key = `${LOCK_PREFIX}MobileUser:${id}`;
    const metadata = {
      requestId: `req-${i}`,
      type: "MOBILE_USER_BLOCK",
      currentLevel: 1,
      requiredLevels: 2,
      requestedBy: { name: "Stress Test", email: "stress@test.com" },
      payloadHash: "deadbeef".repeat(8),
      status: "PENDING",
      lockedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    };
    pipeline.set(key, JSON.stringify(metadata), "EX", 300);
  }
  await pipeline.exec();
  console.log(`  Seeded ${count} locks into Redis.`);
  return ids;
}

async function cleanup(redis: Redis, ids: string[]) {
  const pipeline = redis.pipeline();
  for (const id of ids) {
    pipeline.del(`${LOCK_PREFIX}MobileUser:${id}`);
  }
  await pipeline.exec();
}

async function benchSerial(redis: Redis, ids: string[]): Promise<number> {
  const start = performance.now();
  for (const id of ids) {
    await redis.get(`${LOCK_PREFIX}MobileUser:${id}`);
  }
  return performance.now() - start;
}

async function benchBatchMget(redis: Redis, ids: string[]): Promise<number> {
  const keys = ids.map((id) => `${LOCK_PREFIX}MobileUser:${id}`);
  const start = performance.now();
  await redis.mget(...keys);
  return performance.now() - start;
}

async function benchMongoFallback(
  mongo: MongoClient,
  ids: string[]
): Promise<number> {
  const coll = mongo.db(MONGO_DB).collection("approval_requests");
  const start = performance.now();
  await coll
    .find(
      { targetEntityType: "MobileUser", targetEntityId: { $in: ids }, status: "PENDING" },
      { projection: { _id: 1, targetEntityId: 1, payloadHash: 1, expiresAt: 1 } }
    )
    .toArray();
  return performance.now() - start;
}

function report(label: string, ms: number, count: number) {
  console.log(
    `  ${label.padEnd(40)} ${ms.toFixed(1).padStart(8)} ms   (${(ms / count).toFixed(2)} ms/entity)`
  );
}

async function run() {
  const redis = new Redis({ host: REDIS_HOST, port: REDIS_PORT });
  const mongo = new MongoClient(MONGO_URI);
  await mongo.connect();

  console.log(`\n=== Approval Lock Stress Test (N=${SEED_COUNT}) ===\n`);

  // Seed
  const ids = await seed(redis, SEED_COUNT);

  // Warm up
  await redis.ping();

  // --- Redis serial (old per-row pattern) ---
  const serialMs = await benchSerial(redis, ids);
  report(`Serial GET x${SEED_COUNT} (old per-row)`, serialMs, SEED_COUNT);

  // --- Redis MGET (new batch) ---
  const mgetMs = await benchBatchMget(redis, ids);
  report(`Batch MGET x${SEED_COUNT} (new DataLoader)`, mgetMs, SEED_COUNT);

  // --- Simulate DataLoader with cold Redis (MongoDB fallback) ---
  await cleanup(redis, ids);
  const mongoMs = await benchMongoFallback(mongo, ids);
  report(`MongoDB $in x${SEED_COUNT} (cold Redis fallback)`, mongoMs, SEED_COUNT);

  console.log("\n--- Speedup ---");
  console.log(`  Batch vs Serial: ${(serialMs / mgetMs).toFixed(1)}x faster`);
  console.log(`  Pass threshold: MGET < 5ms? ${mgetMs < 5 ? "✅ YES" : "❌ NO"}`);
  console.log(`  Pass threshold: MongoDB < 30ms? ${mongoMs < 30 ? "✅ YES" : "❌ NO"}`);
  console.log(`  Pass threshold: Serial speedup > 10x? ${serialMs / mgetMs > 10 ? "✅ YES" : "❌ NO"}`);

  // --- Different N values ---
  console.log("\n--- Batch MGET at different scales ---");
  for (const n of [10, 50, 100, 500]) {
    const nIds = await seed(redis, n);
    const t = await benchBatchMget(redis, nIds);
    console.log(`  MGET N=${n}: ${t.toFixed(1)} ms`);
    await cleanup(redis, nIds);
  }

  await redis.quit();
  await mongo.close();
  console.log("\n=== Done ===\n");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
