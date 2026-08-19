import { accountCategories } from "./pt/accountCategories";
import { accounts } from "./pt/accounts";
import { adminUsers } from "./pt/adminUsers";
import { approvalLevels } from "./pt/approvalLevels";
import { approvals } from "./pt/approvals";
import { auditLogs } from "./pt/auditLogs";
import { billers } from "./pt/billers";
import { checkbook } from "./pt/checkbook";
import { common } from "./pt/common";
import { coreBanking } from "./pt/coreBanking";
import { dashboard } from "./pt/dashboard";
import { databaseConnectionDialog } from "./pt/databaseConnectionDialog";
import { databaseConnections } from "./pt/databaseConnections";
import { exchangeRates } from "./pt/exchangeRates";
import { forms } from "./pt/forms";
import { language } from "./pt/language";
import { loginAttempts } from "./pt/loginAttempts";
import { mobileUsers } from "./pt/mobileUsers";
import { registrations } from "./pt/registrations";
import { sidebar } from "./pt/sidebar";
import { statementTemplates } from "./pt/statementTemplates";
import { systemLogs } from "./pt/systemLogs";
import { systemSettings } from "./pt/systemSettings";
import { thirdParty } from "./pt/thirdParty";
import { transactions } from "./pt/transactions";
import { wallet } from "./pt/wallet";
import { workflows } from "./pt/workflows";

export const pt = {
  accountCategories,
  accounts,
  adminUsers,
  approvalLevels,
  approvals,
  auditLogs,
  billers,
  checkbook,
  common,
  coreBanking,
  dashboard,
  databaseConnectionDialog,
  databaseConnections,
  exchangeRates,
  forms,
  language,
  loginAttempts,
  mobileUsers,
  registrations,
  sidebar,
  statementTemplates,
  systemLogs,
  systemSettings,
  thirdParty,
  transactions,
  wallet,
  workflows,
} as const;
