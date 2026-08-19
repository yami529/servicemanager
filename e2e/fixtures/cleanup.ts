import { PrismaClient } from "@prisma/client";
import { MongoClient } from "mongodb";
import { Redis } from "ioredis";
import { E2E_MARKER, E2E_NAME_PREFIX } from "./constants";

export async function cleanupPostgres(prisma: PrismaClient): Promise<void> {
  // Admin users created by E2E
  await prisma.adminWebUser.deleteMany({
    where: { email: { startsWith: E2E_MARKER } },
  });

  // Roles created by E2E (system roles are never deleted)
  await prisma.role.deleteMany({
    where: { name: { startsWith: E2E_NAME_PREFIX }, isSystem: false },
  });

  // Third-party clients created by E2E
  await prisma.thirdPartyClient.deleteMany({
    where: {
      OR: [
        { name: { startsWith: E2E_NAME_PREFIX } },
        { contactEmail: { startsWith: E2E_MARKER } },
      ],
    },
  });
}

export async function cleanupMongo(mongoClient: MongoClient): Promise<void> {
  const db = mongoClient.db();

  // Approval requests where E2E users are involved as maker or voter.
  // approval_configs is intentionally never touched.
  await db.collection("approval_requests").deleteMany({
    $or: [
      { "requestedBy.email": { $regex: `^${E2E_MARKER}` } },
      { "votes.approver.email": { $regex: `^${E2E_MARKER}` } },
    ],
  });
}

export async function cleanupRedis(redis: Redis): Promise<void> {
  // Best-effort removal of any Redis keys that mention E2E users.
  // Scan in batches to avoid blocking production Redis.
  const stream = redis.scanStream({ match: `*${E2E_MARKER}*`, count: 100 });
  const pipeline = redis.pipeline();
  let keyCount = 0;

  for await (const keys of stream) {
    if (Array.isArray(keys) && keys.length > 0) {
      for (const key of keys) {
        pipeline.del(key as string);
        keyCount++;
      }
    }
  }

  if (keyCount > 0) {
    await pipeline.exec();
  }
}
