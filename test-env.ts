import { prisma } from "./lib/db/prisma";

console.log("DATABASE_URL from process.env:", process.env.DATABASE_URL);
console.log("MONGO_URI from process.env:", process.env.MONGO_URI);

try {
  const result = await prisma.$queryRaw`SELECT 1 as test`;
  console.log("Prisma query result:", result);
} catch (e: any) {
  console.error("Prisma error:", e.message);
} finally {
  await prisma.$disconnect();
}
