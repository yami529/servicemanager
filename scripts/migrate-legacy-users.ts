import { prisma } from "../lib/db/prisma";

async function main() {
  console.log("🔍 Auditing admin users for legacy NULL roleId...");

  const legacyUsers = await prisma.adminWebUser.findMany({
    where: { roleId: null },
    include: { role: true },
  });

  if (legacyUsers.length === 0) {
    console.log("✅ No users found with legacy NULL roleId.");
    return;
  }

  console.log(`\nFound ${legacyUsers.length} users with legacy NULL roleId:`);
  legacyUsers.forEach((user: any) => {
    console.log(` - ${user.email} (${user.name})`);
  });

  // Find the "Super Admin" role
  const superAdminRole = await prisma.role.findUnique({
    where: { name: "Super Admin" },
  });

  if (!superAdminRole) {
    console.error("❌ 'Super Admin' role not found in database. Please run seed script first.");
    return;
  }

  console.log(`\n🚀 Migrating ${legacyUsers.length} users to 'Super Admin' role (ID: ${superAdminRole.id})...`);

  const result = await prisma.adminWebUser.updateMany({
    where: { roleId: null },
    data: { roleId: superAdminRole.id },
  });

  console.log(`✅ Successfully migrated ${result.count} users.`);
}

main()
  .catch((e) => {
    console.error("❌ Error during migration:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
