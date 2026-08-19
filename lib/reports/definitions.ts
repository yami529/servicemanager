export type ReportCategory = 'registrations' | 'transactions' | 'exceptions'

export type ChartType = 'bar' | 'line' | 'pie' | 'donut' | 'area'

export type ChartConfig = {
  type: ChartType
  xAxis: string      // column key for categories / x-axis
  yAxis?: string      // column key for values (omit for count mode)
  seriesKey?: string // column key to split into multiple series (for grouped/stacked)
  yAxisLabel?: string
  countMode?: boolean // when true, count rows per xAxis category (for pie/bar of non-aggregated reports)
}

export type FilterField =
  | { key: string; label: string; type: 'date'; required?: boolean }
  | { key: string; label: string; type: 'select'; required?: boolean; options: { label: string; value: string }[] }
  | { key: string; label: string; type: 'branch-select'; required?: boolean }

export type ColumnDef = {
  key: string
  label: string
  type?: 'date' | 'amount' | 'badge' | 'boolean' | 'text'
  align?: 'left' | 'center' | 'right'
}

export type ReportDefinition = {
  slug: string
  uatRef: string
  name: string
  description: string
  category: ReportCategory
  filters: FilterField[]
  columns: ColumnDef[]
  chartConfig?: ChartConfig
}

// Shared columns for all registered customer reports
const REGISTERED_CUSTOMER_COLUMNS: ColumnDef[] = [
  { key: 'profileId', label: 'Profile ID' },
  { key: 'profileName', label: 'Profile Name' },
  { key: 'customerId', label: 'Customer ID' },
  { key: 'status', label: 'Status', type: 'badge' },
  { key: 'mobileNumber', label: 'Mobile Number' },
  { key: 'kycUpdated', label: 'KYC Updated', type: 'boolean' },
  { key: 'dateOpened', label: 'Date Opened', type: 'date' },
  { key: 'createdBy', label: 'Created By' },
  { key: 'authorisedBy', label: 'Authorised By' },
  { key: 'registeredAt', label: 'Registered At' },
]

export const REPORT_DEFINITIONS: ReportDefinition[] = [
  {
    slug: 'exceptions-log',
    uatRef: '600_4',
    name: 'Exceptions Log Report',
    description: 'Failed login attempts, failed transactions, and suspicious activity incidents.',
    category: 'exceptions',
    filters: [
      { key: 'dateFrom', label: 'Date From', type: 'date', required: true },
      { key: 'dateTo', label: 'Date To', type: 'date', required: true },
      {
        key: 'activityType',
        label: 'Activity Type',
        type: 'select',
        options: [
          { label: 'All', value: 'ALL' },
          { label: 'Login Attempts', value: 'LOGIN_ATTEMPT' },
          { label: 'Failed Transactions', value: 'FAILED_TRANSACTION' },
          { label: 'Suspicious Activity', value: 'SUSPICIOUS_ACTIVITY' },
        ],
      },
    ],
    columns: [
      { key: 'activityType', label: 'Activity Type', type: 'badge' },
      { key: 'occurredAt', label: 'Date & Time', type: 'date' },
      { key: 'userId', label: 'User ID' },
      { key: 'description', label: 'Description / Reason' },
      { key: 'ipAddress', label: 'IP Address' },
    ],
    chartConfig: {
      type: 'donut',
      xAxis: 'activityType',
      countMode: true,
    },
  },
  {
    slug: 'registrations-by-branch',
    uatRef: '600_5',
    name: 'Customer Registrations Grouped by Branch',
    description: 'Mobile banking registrations grouped by branch, filtered by date range.',
    category: 'registrations',
    filters: [
      { key: 'dateFrom', label: 'Date From', type: 'date', required: true },
      { key: 'dateTo', label: 'Date To', type: 'date', required: true },
    ],
    columns: [
      { key: 'branch', label: 'Registered At' },
      { key: 'registeredAt', label: 'Date of Registration', type: 'date' },
      { key: 'accountNumber', label: 'Account Number' },
      { key: 'customerCount', label: 'Cumulative Customers', align: 'right' },
      { key: 'smsAlert', label: 'SMS Alert', type: 'boolean' },
      { key: 'kycUpdatedOn', label: 'KYC Updated On', type: 'date' },
      { key: 'status', label: 'Status', type: 'badge' },
    ],
    chartConfig: {
      type: 'bar',
      xAxis: 'branch',
      yAxis: 'customerCount',
      yAxisLabel: 'Customers',
    },
  },
  {
    slug: 'ft-report',
    uatRef: '600_8',
    name: 'Mobile Banking FTs Report',
    description: 'All FT transactions attached to mobile banking, filtered by type and date.',
    category: 'transactions',
    filters: [
      { key: 'dateFrom', label: 'Date From', type: 'date', required: true },
      { key: 'dateTo', label: 'Date To', type: 'date', required: true },
      {
        key: 'transactionType',
        label: 'Transaction Type',
        type: 'select',
        options: [
          { label: 'All', value: 'ALL' },
          { label: 'Transfer', value: 'TRANSFER' },
          { label: 'Bill Payment', value: 'BILL_PAYMENT' },
          { label: 'Airtime', value: 'AIRTIME' },
          { label: 'Debit', value: 'DEBIT' },
          { label: 'Credit', value: 'CREDIT' },
        ],
      },
    ],
    columns: [
      { key: 'transactionDate', label: 'Date & Time', type: 'date' },
      { key: 'ftReference', label: 'FT Reference' },
      { key: 'account', label: 'Account' },
      { key: 'amount', label: 'Amount', type: 'amount', align: 'right' },
      { key: 'transactionType', label: 'Transaction Type', type: 'badge' },
      { key: 'destinationAccount', label: 'Destination Account' },
      { key: 'destinationBank', label: 'Destination Bank' },
    ],
    chartConfig: {
      type: 'bar',
      xAxis: 'transactionType',
      countMode: true,
      yAxisLabel: 'Transactions',
    },
  },
  {
    slug: 'registered-customers',
    uatRef: '600_12',
    name: 'Registered Customers — All Profiles',
    description: 'All registered mobile banking users.',
    category: 'registrations',
    filters: [
      {
        key: 'status',
        label: 'Status',
        type: 'select',
        options: [
          { label: 'All', value: 'ALL' },
          { label: 'Active', value: 'ACTIVE' },
          { label: 'Deactivated', value: 'DEACTIVATED' },
        ],
      },
    ],
    columns: REGISTERED_CUSTOMER_COLUMNS,
    chartConfig: {
      type: 'donut',
      xAxis: 'status',
      countMode: true,
    },
  },
  {
    slug: 'registered-customers-by-date',
    uatRef: '600_13',
    name: 'Registered Customers Filtered by Date Range',
    description: 'Registered mobile banking users filtered by registration date.',
    category: 'registrations',
    filters: [
      { key: 'dateFrom', label: 'Date From', type: 'date', required: true },
      { key: 'dateTo', label: 'Date To', type: 'date', required: true },
      {
        key: 'status',
        label: 'Status',
        type: 'select',
        options: [
          { label: 'All', value: 'ALL' },
          { label: 'Active', value: 'ACTIVE' },
          { label: 'Deactivated', value: 'DEACTIVATED' },
        ],
      },
    ],
    columns: REGISTERED_CUSTOMER_COLUMNS,
    chartConfig: {
      type: 'line',
      xAxis: 'dateOpened',
      countMode: true,
      yAxisLabel: 'Customers',
    },
  },
  {
    slug: 'registered-customers-grouped-by-branch',
    uatRef: '600_14',
    name: 'Registered Customers Grouped by Branch',
    description: 'All registered mobile banking users sorted and grouped by registration branch.',
    category: 'registrations',
    filters: [
      {
        key: 'status',
        label: 'Status',
        type: 'select',
        options: [
          { label: 'All', value: 'ALL' },
          { label: 'Active', value: 'ACTIVE' },
          { label: 'Deactivated', value: 'DEACTIVATED' },
        ],
      },
    ],
    columns: REGISTERED_CUSTOMER_COLUMNS,
    chartConfig: {
      type: 'donut',
      xAxis: 'status',
      countMode: true,
    },
  },
  {
    slug: 'registered-customers-by-branch',
    uatRef: '600_15',
    name: 'Registered Customers — Select by Branch',
    description: 'All registered mobile banking users at a specific branch.',
    category: 'registrations',
    filters: [
      { key: 'branchId', label: 'Branch', type: 'branch-select', required: true },
      {
        key: 'status',
        label: 'Status',
        type: 'select',
        options: [
          { label: 'All', value: 'ALL' },
          { label: 'Active', value: 'ACTIVE' },
          { label: 'Deactivated', value: 'DEACTIVATED' },
        ],
      },
    ],
    columns: REGISTERED_CUSTOMER_COLUMNS,
    chartConfig: {
      type: 'donut',
      xAxis: 'status',
      countMode: true,
    },
  },
  {
    slug: 'registered-customers-by-opening-date',
    uatRef: '600_16',
    name: 'Registered Customers Grouped by Opening Date',
    description: 'Registered mobile banking users grouped by the date they were opened.',
    category: 'registrations',
    filters: [
      { key: 'dateFrom', label: 'Date From', type: 'date', required: true },
      { key: 'dateTo', label: 'Date To', type: 'date', required: true },
      {
        key: 'status',
        label: 'Status',
        type: 'select',
        options: [
          { label: 'All', value: 'ALL' },
          { label: 'Active', value: 'ACTIVE' },
          { label: 'Deactivated', value: 'DEACTIVATED' },
        ],
      },
    ],
    columns: REGISTERED_CUSTOMER_COLUMNS,
    chartConfig: {
      type: 'line',
      xAxis: 'dateOpened',
      countMode: true,
      yAxisLabel: 'Customers',
    },
  },
  {
    slug: 'transactional-summary',
    uatRef: '600_20',
    name: 'Transactional Summary',
    description: 'All mobile banking transactions aggregated by transaction type.',
    category: 'transactions',
    filters: [
      { key: 'dateFrom', label: 'Date From', type: 'date' },
      { key: 'dateTo', label: 'Date To', type: 'date' },
    ],
    columns: [
      { key: 'transactionType', label: 'Transaction Type', type: 'badge' },
      { key: 'volume', label: 'Volume', align: 'right' },
      { key: 'totalValue', label: 'Total Value', type: 'amount', align: 'right' },
    ],
    chartConfig: {
      type: 'bar',
      xAxis: 'transactionType',
      yAxis: 'volume',
      yAxisLabel: 'Volume',
    },
  },
  {
    slug: 'transactions-by-date',
    uatRef: '600_21',
    name: 'Transactions List Filtered by Date Range',
    description: 'All mobile banking transactions within a date range.',
    category: 'transactions',
    filters: [
      { key: 'dateFrom', label: 'Date From', type: 'date', required: true },
      { key: 'dateTo', label: 'Date To', type: 'date', required: true },
    ],
    columns: [
      { key: 'transactionType', label: 'Transaction Type', type: 'badge' },
      { key: 'volume', label: 'Volume', align: 'right' },
      { key: 'totalValue', label: 'Total Value', type: 'amount', align: 'right' },
      { key: 'transactionDate', label: 'Transaction Date', type: 'date' },
    ],
    chartConfig: {
      type: 'line',
      xAxis: 'transactionDate',
      yAxis: 'volume',
      yAxisLabel: 'Volume',
    },
  },
  {
    slug: 'transactions-by-category-date',
    uatRef: '600_22',
    name: 'Transactions Summary Grouped by Category & Date',
    description: 'Mobile banking transactions grouped by category and date within a date range.',
    category: 'transactions',
    filters: [
      { key: 'dateFrom', label: 'Date From', type: 'date', required: true },
      { key: 'dateTo', label: 'Date To', type: 'date', required: true },
    ],
    columns: [
      { key: 'transactionType', label: 'Transaction Type', type: 'badge' },
      { key: 'transactionDate', label: 'Date', type: 'date' },
      { key: 'volume', label: 'Volume', align: 'right' },
      { key: 'totalValue', label: 'Total Value', type: 'amount', align: 'right' },
    ],
    chartConfig: {
      type: 'area',
      xAxis: 'transactionDate',
      yAxis: 'volume',
      seriesKey: 'transactionType',
      yAxisLabel: 'Volume',
    },
  },
  {
    slug: 'transactions-by-category',
    uatRef: '600_23',
    name: 'Transactions Summary Grouped by Category',
    description: 'Mobile banking transactions grouped by category within a date range.',
    category: 'transactions',
    filters: [
      { key: 'dateFrom', label: 'Date From', type: 'date', required: true },
      { key: 'dateTo', label: 'Date To', type: 'date', required: true },
    ],
    columns: [
      { key: 'transactionType', label: 'Transaction Type', type: 'badge' },
      { key: 'volume', label: 'Volume', align: 'right' },
      { key: 'totalValue', label: 'Total Value', type: 'amount', align: 'right' },
    ],
    chartConfig: {
      type: 'pie',
      xAxis: 'transactionType',
      yAxis: 'volume',
      yAxisLabel: 'Volume',
    },
  },
  {
    slug: 'transactions-by-description-date',
    uatRef: '600_24',
    name: 'Transactions Summary Grouped by Description & Date',
    description: 'Mobile banking transactions grouped by description and date within a date range.',
    category: 'transactions',
    filters: [
      { key: 'dateFrom', label: 'Date From', type: 'date', required: true },
      { key: 'dateTo', label: 'Date To', type: 'date', required: true },
    ],
    columns: [
      { key: 'description', label: 'Description' },
      { key: 'transactionDate', label: 'Date', type: 'date' },
      { key: 'volume', label: 'Volume', align: 'right' },
      { key: 'totalValue', label: 'Total Value', type: 'amount', align: 'right' },
    ],
    chartConfig: {
      type: 'line',
      xAxis: 'transactionDate',
      yAxis: 'volume',
      seriesKey: 'description',
      yAxisLabel: 'Volume',
    },
  },
  {
    slug: 'transaction-trends',
    uatRef: '600_26',
    name: 'Transaction Trends Report',
    description: "Transaction trends cross-referenced with users' branch of registration.",
    category: 'transactions',
    filters: [
      { key: 'dateFrom', label: 'Date From', type: 'date', required: true },
      { key: 'dateTo', label: 'Date To', type: 'date', required: true },
    ],
    columns: [
      { key: 'transactionType', label: 'Transaction Type', type: 'badge' },
      { key: 'branchOfRegistration', label: 'Branch of Registration' },
      { key: 'dateOfRegistration', label: 'Date of Registration', type: 'date' },
      { key: 'volume', label: 'Volume', align: 'right' },
      { key: 'totalValue', label: 'Total Value', type: 'amount', align: 'right' },
    ],
    chartConfig: {
      type: 'bar',
      xAxis: 'branchOfRegistration',
      yAxis: 'volume',
      seriesKey: 'transactionType',
      yAxisLabel: 'Volume',
    },
  },
  {
    slug: 'locked-users',
    uatRef: '600_31',
    name: 'Locked / Blocked Users Report',
    description: 'Mobile banking users whose accounts are currently blocked, filterable by date blocked and branch.',
    category: 'exceptions',
    filters: [
      { key: 'dateFrom', label: 'Date From', type: 'date' },
      { key: 'dateTo', label: 'Date To', type: 'date' },
      { key: 'branchId', label: 'Branch', type: 'branch-select' },
    ],
    columns: [
      { key: 'profileName', label: 'Profile Name' },
      { key: 'customerNumber', label: 'Customer Number' },
      { key: 'phoneNumber', label: 'Phone Number' },
      { key: 'branch', label: 'Branch' },
      { key: 'blockedAt', label: 'Date Blocked', type: 'date' },
      { key: 'blockedBy', label: 'Blocked By' },
      { key: 'blockReason', label: 'Reason' },
      { key: 'failedLoginAttempts', label: 'Failed Attempts', align: 'right' },
    ],
  },
  {
    slug: 'failed-transactions',
    uatRef: '600_30',
    name: 'Failed Transactions',
    description: 'Transactions that did not complete, with failure reason.',
    category: 'exceptions',
    filters: [
      { key: 'dateFrom', label: 'Date From', type: 'date', required: true },
      { key: 'dateTo', label: 'Date To', type: 'date', required: true },
    ],
    columns: [
      { key: 'transactionDate', label: 'Date & Time', type: 'date' },
      { key: 'transactionType', label: 'Transaction Type', type: 'badge' },
      { key: 'ftReference', label: 'FT Reference' },
      { key: 'reasonForFailure', label: 'Reason for Failure' },
    ],
    chartConfig: {
      type: 'donut',
      xAxis: 'reasonForFailure',
      countMode: true,
    },
  },
]
