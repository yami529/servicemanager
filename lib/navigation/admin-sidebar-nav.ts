import {
  Activity,
  ArrowLeftRight,
  Banknote,
  Bell,
  ClipboardList,
  Clock,
  Database,
  FileText,
  Globe,
  History,
  Image as ImageIcon,
  Key,
  Landmark,
  Layers,
  LayoutDashboard,
  HelpCircle,
  MapPin,
  MessageCircle,
  Receipt,
  Save,
  ScrollText,
  Settings,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Smartphone,
  Store,
  Tag,
  UserCog,
  UserPlus,
  Users,
  Wallet,
  Wifi,
  Wrench,
  Workflow,
  FileCheck,
  BarChart3,
  type LucideIcon,
} from "lucide-react";

export type SidebarSectionId =
  | "mobileBanking"
  | "wallet"
  | "billers"
  | "merchant"
  | "configuration"
  | "customerCare"
  | "reports"
  | "system"
  | "administration";

export type SidebarLinkItem = {
  kind: "link";
  href: string;
  icon: LucideIcon;
  labelKey: string;
  permission?: { resource: string; action: string };
  permissions?: Array<{ resource: string; action: string }>;
};

export type SidebarItem =
  | SidebarLinkItem
  | {
    kind: "checkbookRequests";
    labelKey: string;
    permission?: { resource: string; action: string };
    permissions?: Array<{ resource: string; action: string }>;
  };

export type SidebarSection = {
  id: SidebarSectionId;
  icon: LucideIcon;
  labelKey: string;
  activePrefixes: string[];
  items: SidebarItem[];
  permission?: { resource: string; action: string };
  permissions?: Array<{ resource: string; action: string }>;
};

export const SIDEBAR_DASHBOARD: SidebarLinkItem = {
  kind: "link",
  href: "/",
  icon: LayoutDashboard,
  labelKey: "sidebar.dashboard",
};

export const SIDEBAR_PROFILE: SidebarLinkItem = {
  kind: "link",
  href: "/profile",
  icon: UserCog,
  labelKey: "sidebar.profile",
};

export const SIDEBAR_SECTIONS: SidebarSection[] = [
  {
    id: "mobileBanking",
    icon: Smartphone,
    labelKey: "sidebar.mobileBanking",
    activePrefixes: ["/mobile-banking", "/mobile-banking/cardless-withdrawals"],
    permission: { resource: "mobile_users", action: "read" },
    items: [
      {
        kind: "link",
        href: "/mobile-banking/users",
        icon: Users,
        labelKey: "sidebar.users",
        permission: { resource: "mobile_users", action: "read" },
      },
      {
        kind: "link",
        href: "/mobile-banking/accounts",
        icon: Landmark,
        labelKey: "sidebar.accounts",
        permission: { resource: "accounts", action: "read" },
      },
      {
        kind: "link",
        href: "/mobile-banking/transactions",
        icon: ArrowLeftRight,
        labelKey: "sidebar.transactions",
        permission: { resource: "transactions", action: "read" },
      },
      {
        kind: "link",
        href: "/mobile-banking/scheduled-payments",
        icon: Clock,
        labelKey: "sidebar.scheduledPayments",
        permission: { resource: "transactions", action: "read" },
      },
      {
        kind: "link",
        href: "/mobile-banking/account-categories",
        icon: Tag,
        labelKey: "sidebar.accountCategories",
        permission: { resource: "system_config", action: "read" },
      },
      {
        kind: "link",
        href: "/mobile-banking/transaction-type-limits",
        icon: SlidersHorizontal,
        labelKey: "sidebar.transactionTypeLimits",
        permission: { resource: "system_config", action: "read" },
      },
      {
        kind: "link",
        href: "/mobile-banking/registration-requests",
        icon: UserPlus,
        labelKey: "sidebar.registrationRequests",
        permission: { resource: "registration_requests", action: "read" },
      },
      {
        kind: "checkbookRequests",
        labelKey: "sidebar.checkbookRequests",
        permission: { resource: "checkbook_requests", action: "read" },
      },
      {
        kind: "link",
        href: "/mobile-banking/cardless-withdrawals",
        icon: Banknote,
        labelKey: "sidebar.cardlessWithdrawals",
        permission: { resource: "cardless_withdrawals", action: "read" },
      },
    ],
  },
  {
    id: "wallet",
    icon: Wallet,
    labelKey: "sidebar.wallet",
    activePrefixes: ["/wallet"],
    permission: { resource: "wallet", action: "read" },
    items: [
      {
        kind: "link",
        href: "/wallet/users",
        icon: Users,
        labelKey: "sidebar.users",
        permission: { resource: "wallet", action: "read" },
      },
      {
        kind: "link",
        href: "/wallet/kyc",
        icon: Shield,
        labelKey: "sidebar.kyc",
        permission: { resource: "wallet", action: "read" },
      },
      {
        kind: "link",
        href: "/wallet/tiers",
        icon: Layers,
        labelKey: "sidebar.tiers",
        permission: { resource: "wallet", action: "read" },
      },
    ],
  },
  {
    id: "merchant",
    icon: Store,
    labelKey: "sidebar.merchants",
    activePrefixes: ["/merchants", "/system/merchant-requirements"],
    permission: { resource: "merchants", action: "read" },
    items: [
      {
        kind: "link",
        href: "/merchants",
        icon: Store,
        labelKey: "sidebar.merchants",
        permission: { resource: "merchants", action: "read" },
      },
      {
        kind: "link",
        href: "/system/merchant-requirements",
        icon: FileCheck,
        labelKey: "sidebar.merchantRequirements",
        permission: { resource: "merchants", action: "read" },
      },
    ],
  },
  {
    id: "billers",
    icon: Receipt,
    labelKey: "sidebar.billers",
    activePrefixes: ["/mobile-banking/billers"],
    permission: { resource: "system_config", action: "read" },
    items: [
      {
        kind: "link",
        href: "/mobile-banking/billers",
        icon: Settings,
        labelKey: "sidebar.billerConfiguration",
        permission: { resource: "system_config", action: "read" },
      },
      {
        kind: "link",
        href: "/mobile-banking/billers/reports",
        icon: BarChart3,
        labelKey: "sidebar.billerReports",
        permission: { resource: "system_config", action: "read" },
      },
    ],
  },
  {
    id: "configuration",
    icon: Settings,
    labelKey: "sidebar.configuration",
    activePrefixes: [
      "/system/forms",
      "/system/workflows",
      "/system/app-screens",
      "/system/exchange-rates",
      "/system/translations",
      "/system/providers",
      "/system/statement-templates",
      "/system/notification-channels",
    ],
    permission: { resource: "system_config", action: "read" },
    items: [
      {
        kind: "link",
        href: "/system/forms",
        icon: FileText,
        labelKey: "sidebar.forms",
        permission: { resource: "system_config", action: "read" },
      },
      {
        kind: "link",
        href: "/system/workflows",
        icon: Workflow,
        labelKey: "sidebar.workflows",
        permission: { resource: "system_config", action: "read" },
      },
      {
        kind: "link",
        href: "/system/app-screens",
        icon: Smartphone,
        labelKey: "sidebar.appScreens",
        permission: { resource: "system_config", action: "read" },
      },
      {
        kind: "link",
        href: "/system/banners",
        icon: ImageIcon,
        labelKey: "sidebar.banners",
        permission: { resource: "banners", action: "read" },
      },
      {
        kind: "link",
        href: "/system/external-banks",
        icon: Landmark,
        labelKey: "sidebar.externalBanks",
        permission: { resource: "system_config", action: "read" },
      },
      {
        kind: "link",
        href: "/system/exchange-rates",
        icon: ArrowLeftRight,
        labelKey: "sidebar.exchangeRates",
        permission: { resource: "system_config", action: "read" },
      },
      {
        kind: "link",
        href: "/system/translations",
        icon: Globe,
        labelKey: "sidebar.translations",
        permission: { resource: "system_config", action: "read" },
      },
      {
        kind: "link",
        href: "/system/providers",
        icon: Wifi,
        labelKey: "sidebar.providers",
        permission: { resource: "system_config", action: "read" },
      },
      {
        kind: "link",
        href: "/system/statement-templates",
        icon: FileText,
        labelKey: "sidebar.statementTemplates",
        permission: { resource: "system_config", action: "read" },
      },
      {
        kind: "link",
        href: "/system/notification-channels",
        icon: Bell,
        labelKey: "sidebar.notificationChannels",
        permission: { resource: "system_config", action: "read" },
      },
    ],
  },
  {
    id: "customerCare",
    icon: Users,
    labelKey: "sidebar.customerCare",
    activePrefixes: ["/customer-care"],
    permission: { resource: "support_tickets", action: "read" },
    items: [
      {
        kind: "link",
        href: "/customer-care/tickets",
        icon: UserCog,
        labelKey: "sidebar.tickets",
        permission: { resource: "support_tickets", action: "read" },
      },
      {
        kind: "link",
        href: "/customer-care/branch-locations",
        icon: MapPin,
        labelKey: "sidebar.branchLocations",
        permission: { resource: "support_tickets", action: "read" },
      },
      {
        kind: "link",
        href: "/customer-care/faqs",
        icon: HelpCircle,
        labelKey: "sidebar.faqs",
        permission: { resource: "support_tickets", action: "read" },
      },
      {
        kind: "link",
        href: "/customer-care/terms-and-conditions",
        icon: FileText,
        labelKey: "sidebar.termsAndConditions",
        permission: { resource: "support_tickets", action: "read" },
      },
      {
        kind: "link",
        href: "/customer-care/privacy-policy",
        icon: Shield,
        labelKey: "sidebar.privacyPolicy",
        permission: { resource: "support_tickets", action: "read" },
      },
      {
        kind: "link",
        href: "/customer-care/contact-information",
        icon: MessageCircle,
        labelKey: "sidebar.contactInformation",
        permission: { resource: "contact_information", action: "read" },
      },
    ],
  },
  {
    id: "reports",
    icon: BarChart3,
    labelKey: "sidebar.reports",
    activePrefixes: ["/reports"],
    permissions: [
      { resource: "mobile_users", action: "read" },
      { resource: "transactions",  action: "read" },
      { resource: "admin_users",   action: "read" },
    ],
    items: [
      {
        kind: "link",
        href: "/reports",
        icon: BarChart3,
        labelKey: "sidebar.reportsHub",
        permissions: [
          { resource: "mobile_users", action: "read" },
          { resource: "transactions",  action: "read" },
          { resource: "admin_users",   action: "read" },
        ],
      },
    ],
  },
  {
    id: "system",
    icon: Wrench,
    labelKey: "sidebar.system",
    activePrefixes: [
      "/system/databases",
      "/system/core-banking",
      "/system/migrations",
      "/system/backups",
      "/system/settings",
    ],
    permission: { resource: "system_config", action: "read" },
    items: [
      {
        kind: "link",
        href: "/system/settings",
        icon: Settings,
        labelKey: "sidebar.settings",
        permission: { resource: "system_config", action: "read" },
      },
      {
        kind: "link",
        href: "/system/databases",
        icon: Database,
        labelKey: "sidebar.databaseManagement",
        permission: { resource: "system_config", action: "read" },
      },
      {
        kind: "link",
        href: "/system/core-banking",
        icon: Database,
        labelKey: "sidebar.coreBanking",
        permission: { resource: "system_config", action: "read" },
      },
      {
        kind: "link",
        href: "/system/migrations",
        icon: ArrowLeftRight,
        labelKey: "sidebar.migrations",
        permission: { resource: "system_config", action: "read" },
      },
      {
        kind: "link",
        href: "/system/backups",
        icon: Save,
        labelKey: "sidebar.backups",
        permission: { resource: "backups", action: "read" },
      },
    ],
  },
  {
    id: "administration",
    icon: Shield,
    labelKey: "sidebar.administration",
    activePrefixes: [
      "/admin-users",
      "/system/login-attempts",
      "/system/audit-logs",
      "/system/logs",
      "/system/third-party",
      "/system/roles",
      "/services",
      "/administration/approvals",
      "/administration/notification-log",
    ],
    permission: { resource: "admin_users", action: "read" },
    items: [
      {
        kind: "link",
        href: "/admin-users",
        icon: Users,
        labelKey: "sidebar.adminUsers",
        permission: { resource: "admin_users", action: "read" },
      },
      {
        kind: "link",
        href: "/system/roles",
        icon: Shield,
        labelKey: "sidebar.roles",
        permission: { resource: "roles", action: "read" },
      },
      {
        kind: "link",
        href: "/system/login-attempts",
        icon: ShieldAlert,
        labelKey: "sidebar.loginAttempts",
        permission: { resource: "admin_users", action: "read" },
      },
      {
        kind: "link",
        href: "/system/audit-logs",
        icon: ClipboardList,
        labelKey: "sidebar.auditLogs",
        permission: { resource: "admin_users", action: "read" },
      },
      {
        kind: "link",
        href: "/system/logs",
        icon: ScrollText,
        labelKey: "sidebar.systemLogs",
        permission: { resource: "admin_users", action: "read" },
      },
      {
        kind: "link",
        href: "/administration/notification-log",
        icon: History,
        labelKey: "sidebar.notificationLog",
        permission: { resource: "admin_users", action: "read" },
      },
      {
        kind: "link",
        href: "/system/third-party",
        icon: Key,
        labelKey: "sidebar.thirdPartyApi",
        permission: { resource: "system_config", action: "read" },
      },
      {
        kind: "link",
        href: "/administration/approvals",
        icon: FileCheck,
        labelKey: "sidebar.approvals",
        permission: { resource: "approval_requests", action: "read" },
      },
      {
        kind: "link",
        href: "/administration/approval-levels",
        icon: Settings,
        labelKey: "sidebar.approvalLevels",
        permission: { resource: "approval_config", action: "read" },
      },
      {
        kind: "link",
        href: "/services",
        icon: Activity,
        labelKey: "sidebar.servicesMonitor",
        permission: { resource: "system_config", action: "read" },
      },
    ],
  },
];
