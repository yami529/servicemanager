import { prisma } from "./client";

/**
 * Seed script for roles and permissions
 * Creates default roles and permissions for the ACL system
 */
export async function seedRolesAndPermissions() {
  console.log("🌱 Seeding roles and permissions...");

  // Define permissions
  const permissionsList = [
    // Mobile Users
    { resource: "mobile_users", action: "read", description: "View mobile users" },
    { resource: "mobile_users", action: "create", description: "Create mobile users" },
    { resource: "mobile_users", action: "update", description: "Update mobile user details" },
    { resource: "mobile_users", action: "delete", description: "Delete mobile users" },

    // Transactions
    { resource: "transactions", action: "read", description: "View transactions" },
    { resource: "transactions", action: "create", description: "Initiate transactions" },
    { resource: "transactions", action: "update", description: "Update/retry transactions" },
    { resource: "transactions", action: "approve", description: "Approve transactions" },

    // Exchange Rates
    { resource: "exchange_rates", action: "update", description: "Manage exchange rates" },

    // Accounts
    { resource: "accounts", action: "read", description: "View accounts" },

    // Merchants
    { resource: "merchants", action: "read", description: "View merchants" },
    { resource: "merchants", action: "create", description: "Create merchants" },
    { resource: "merchants", action: "update", description: "Update merchant details" },
    { resource: "merchants", action: "delete", description: "Delete merchants" },

    // Checkbook Requests
    { resource: "checkbook_requests", action: "read", description: "View checkbook requests" },
    { resource: "checkbook_requests", action: "approve", description: "Approve checkbook requests" },
    { resource: "checkbook_requests", action: "reject", description: "Reject checkbook requests" },


    // Registration Requests
    { resource: "registration_requests", action: "read", description: "View registration requests" },
    { resource: "registration_requests", action: "create", description: "Create registration requests" },
    { resource: "registration_requests", action: "approve", description: "Approve registrations" },

    // Admin Users
    { resource: "admin_users", action: "read", description: "View admin users" },
    { resource: "admin_users", action: "create", description: "Create admin users" },
    { resource: "admin_users", action: "update", description: "Update admin users" },

    // Roles & Permissions
    { resource: "roles", action: "read", description: "View roles" },
    { resource: "roles", action: "create", description: "Create roles" },
    { resource: "roles", action: "update", description: "Update roles" },
    { resource: "roles", action: "delete", description: "Delete roles" },

    // Customer Support
    { resource: "support_tickets", action: "read", description: "View support tickets" },
    { resource: "support_tickets", action: "create", description: "Create support tickets" },
    { resource: "support_tickets", action: "update", description: "Update support tickets" },
    { resource: "support_tickets", action: "close", description: "Close support tickets" },

    // Wallet
    { resource: "wallet", action: "read", description: "View wallet data" },
    { resource: "wallet", action: "create", description: "Create wallet accounts" },
    { resource: "wallet", action: "update", description: "Update wallet settings" },
    { resource: "wallet", action: "delete", description: "Delete wallet accounts" },

    // System Configuration
    { resource: "system_config", action: "read", description: "View system configuration" },
    { resource: "system_config", action: "create", description: "Create system configuration" },
    { resource: "system_config", action: "update", description: "Update system configuration" },
    { resource: "system_config", action: "delete", description: "Delete system configuration" },

    // Reports
    { resource: "reports", action: "registrations_read", description: "View registration reports" },
    { resource: "reports", action: "transactions_read", description: "View transaction reports" },
    { resource: "reports", action: "exceptions_read", description: "View exception reports" },

    // Backups
    { resource: "backups", action: "read", description: "View backups" },
    { resource: "backups", action: "create", description: "Create backups" },
    { resource: "backups", action: "restore", description: "Restore from backups" },
    { resource: "backups", action: "delete", description: "Delete backups" },

    // Cardless Withdrawals
    { resource: "cardless_withdrawals", action: "read", description: "View cardless withdrawals" },
    { resource: "cardless_withdrawals", action: "update", description: "Cancel cardless withdrawals" },

    // Approval System
    { resource: "approval_requests", action: "read", description: "View approval requests" },
    { resource: "approval_requests", action: "approve", description: "Approve or reject requests" },
    { resource: "approval_requests", action: "cancel", description: "Cancel own pending requests" },
    { resource: "approval_config", action: "read", description: "View approval configuration" },
    { resource: "approval_config", action: "update", description: "Update approval configuration" },

    // Banners
    { resource: "banners", action: "read", description: "View app banners" },
    { resource: "banners", action: "create", description: "Upload new app banners" },
    { resource: "banners", action: "delete", description: "Delete app banners" },

    // Contact Information
    { resource: "contact_information", action: "read", description: "View contact information" },
    { resource: "contact_information", action: "update", description: "Update contact information" },
  ];

  // Create permissions
  console.log("📝 Creating permissions...");
  for (const perm of permissionsList) {
    await prisma.permission.upsert({
      where: {
        resource_action: {
          resource: perm.resource,
          action: perm.action,
        },
      },
      update: {},
      create: perm,
    });
  }
  console.log(`✅ Created ${permissionsList.length} permissions`);

  // Create roles
  console.log("👥 Creating roles...");

  // 1. Super Admin - Full access
  const superAdminRole = await prisma.role.upsert({
    where: { name: "Super Admin" },
    update: {},
    create: {
      name: "Super Admin",
      description: "Full system access with all permissions",
      isSystem: true,
      isActive: true,
    },
  });

  // Assign all permissions to Super Admin
  const allPermissions = await prisma.permission.findMany();
  for (const permission of allPermissions) {
    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: {
          roleId: superAdminRole.id,
          permissionId: permission.id,
        },
      },
      update: {},
      create: {
        roleId: superAdminRole.id,
        permissionId: permission.id,
      },
    });
  }
  console.log(`✅ Super Admin role created with ${allPermissions.length} permissions`);

  // 2. Admin - Most permissions except role management
  const adminRole = await prisma.role.upsert({
    where: { name: "Admin" },
    update: {},
    create: {
      name: "Admin",
      description: "Standard admin with most permissions except role management",
      isSystem: true,
      isActive: true,
    },
  });

  const adminPermissions = allPermissions.filter(
    (p: any) =>
      p.resource !== "roles" &&
      p.resource !== "admin_users" &&
      !(p.resource === "cardless_withdrawals" && p.action !== "read")
  );
  for (const permission of adminPermissions) {
    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: {
          roleId: adminRole.id,
          permissionId: permission.id,
        },
      },
      update: {},
      create: {
        roleId: adminRole.id,
        permissionId: permission.id,
      },
    });
  }
  console.log(`✅ Admin role created with ${adminPermissions.length} permissions`);

  // 3. Customer Support - Limited permissions
  const supportRole = await prisma.role.upsert({
    where: { name: "Customer Support" },
    update: {},
    create: {
      name: "Customer Support",
      description: "Customer support staff with read and ticket management",
      isSystem: true,
      isActive: true,
    },
  });

  const supportPermissions = allPermissions.filter(
    (p: any) =>
      (p.resource === "mobile_users" && p.action === "read") ||
      (p.resource === "accounts" && p.action === "read") ||
      (p.resource === "transactions" && p.action === "read") ||
      (p.resource === "support_tickets") ||
      (p.resource === "registration_requests" && p.action === "read")
  );
  for (const permission of supportPermissions) {
    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: {
          roleId: supportRole.id,
          permissionId: permission.id,
        },
      },
      update: {},
      create: {
        roleId: supportRole.id,
        permissionId: permission.id,
      },
    });
  }
  console.log(`✅ Customer Support role created with ${supportPermissions.length} permissions`);

  // 4. Viewer - Read-only access
  const viewerRole = await prisma.role.upsert({
    where: { name: "Viewer" },
    update: {},
    create: {
      name: "Viewer",
      description: "Read-only access to view data and reports",
      isSystem: true,
      isActive: true,
    },
  });

  const viewerPermissions = allPermissions.filter(
    (p: any) => p.action === "read" && p.resource !== "system_config"
  );
  for (const permission of viewerPermissions) {
    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: {
          roleId: viewerRole.id,
          permissionId: permission.id,
        },
      },
      update: {},
      create: {
        roleId: viewerRole.id,
        permissionId: permission.id,
      },
    });
  }
  console.log(`✅ Viewer role created with ${viewerPermissions.length} permissions`);

  // 5. Operations - Transaction and approval focused
  const operationsRole = await prisma.role.upsert({
    where: { name: "Operations" },
    update: {},
    create: {
      name: "Operations",
      description: "Operations team with transaction and approval permissions",
      isSystem: true,
      isActive: true,
    },
  });

  const operationsPermissions = allPermissions.filter(
    (p: any) =>
      (p.resource === "transactions") ||
      (p.resource === "checkbook_requests") ||
      (p.resource === "cardless_withdrawals" && p.action === "read") ||
      (p.resource === "registration_requests") ||
      (p.resource === "mobile_users" && p.action === "read") ||
      (p.resource === "accounts" && (p.action === "read" || p.action === "update")) ||
      (p.resource === "wallet") ||
      (p.resource === "reports") ||
      (p.resource === "approval_requests")
  );
  for (const permission of operationsPermissions) {
    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: {
          roleId: operationsRole.id,
          permissionId: permission.id,
        },
      },
      update: {},
      create: {
        roleId: operationsRole.id,
        permissionId: permission.id,
      },
    });
  }
  console.log(`✅ Operations role created with ${operationsPermissions.length} permissions`);

  // 6. Operations DFS - Digital Financial Services focused
  const operationsDfsRole = await prisma.role.upsert({
    where: { name: "Operations DFS" },
    update: {},
    create: {
      name: "Operations DFS",
      description: "Digital Financial Services operations with read and export focus",
      isSystem: true,
      isActive: true,
    },
  });

  const operationsDfsPermissions = allPermissions.filter(
    (p: any) =>
      (p.resource === "accounts" && (p.action === "read" || p.action === "export")) ||
      (p.resource === "checkbook_requests" && p.action === "read") ||
      (p.resource === "mobile_users" && (p.action === "read" || p.action === "export")) ||
      (p.resource === "registration_requests" && p.action === "read") ||
      (p.resource === "reports" && (p.action === "read" || p.action === "export")) ||
      (p.resource === "support_tickets") ||
      (p.resource === "transactions" && (p.action === "read" || p.action === "export")) ||
      (p.resource === "wallet" && p.action === "read")
  );
  for (const permission of operationsDfsPermissions) {
    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: {
          roleId: operationsDfsRole.id,
          permissionId: permission.id,
        },
      },
      update: {},
      create: {
        roleId: operationsDfsRole.id,
        permissionId: permission.id,
      },
    });
  }
  console.log(`✅ Operations DFS role created with ${operationsDfsPermissions.length} permissions`);

  console.log("\n✅ Roles and permissions seeded successfully!");
  console.log("\nCreated roles:");
  console.log("  - Super Admin (full access)");
  console.log("  - Admin (most permissions)");
  console.log("  - Operations (transaction & approvals)");
  console.log("  - Operations DFS (digital financial services)");
  console.log("  - Customer Support (support tickets)");
  console.log("  - Viewer (read-only)");
}

if (require.main === module) {
  seedRolesAndPermissions()
    .catch((e) => {
      console.error("❌ Error seeding roles and permissions:", e);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
