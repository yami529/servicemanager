/* global React */
// Fake data + sidebar nav config for the admin UI kit.

const NAV_SECTIONS = [
  { id: 'mobileBanking', icon: 'smartphone', label: 'Mobile Banking', items: [
    { href: 'users',                 icon: 'users',     label: 'Users' },
    { href: 'accounts',              icon: 'landmark',  label: 'Accounts' },
    { href: 'transactions',          icon: 'swap',      label: 'Transactions' },
    { href: 'scheduled-payments',    icon: 'clock',     label: 'Scheduled Payments' },
    { href: 'account-categories',    icon: 'tag',       label: 'Account Categories' },
    { href: 'registrations',         icon: 'userPlus',  label: 'Registration Requests' },
    { href: 'checkbooks',            icon: 'fileCheck', label: 'Checkbook Requests' },
    { href: 'cardless-withdrawals',  icon: 'banknote',  label: 'Cardless Withdrawals' },
  ]},
  { id: 'wallet', icon: 'wallet', label: 'Wallet', items: [
    { href: 'wallet-users',          icon: 'users',     label: 'Users' },
    { href: 'wallet-kyc',            icon: 'shield',    label: 'KYC' },
    { href: 'wallet-tiers',          icon: 'layers',    label: 'Tiers' },
  ]},
  { id: 'merchants', icon: 'store', label: 'Merchants', items: [
    { href: 'merchants',             icon: 'store',     label: 'Merchants' },
    { href: 'merchant-reqs',         icon: 'fileCheck', label: 'Merchant Requirements' },
  ]},
  { id: 'billers', icon: 'receipt', label: 'Billers', items: [
    { href: 'billers',               icon: 'settings',  label: 'Biller Configuration' },
    { href: 'biller-reports',        icon: 'bars',      label: 'Biller Reports' },
  ]},
  { id: 'configuration', icon: 'settings', label: 'Configuration', items: [
    { href: 'forms',                 icon: 'fileText',  label: 'Forms' },
    { href: 'workflows',             icon: 'workflow',  label: 'Workflows' },
    { href: 'app-screens',           icon: 'smartphone',label: 'App Screens' },
    { href: 'banners',               icon: 'image',     label: 'Banners' },
    { href: 'external-banks',        icon: 'landmark',  label: 'External Banks' },
    { href: 'exchange-rates',        icon: 'swap',      label: 'Exchange Rates' },
    { href: 'translations',          icon: 'globe',     label: 'Translations' },
  ]},
  { id: 'customerCare', icon: 'users', label: 'Customer Care', items: [
    { href: 'tickets',               icon: 'userCog',      label: 'Tickets' },
    { href: 'branch-locations',      icon: 'mapPin',       label: 'Branch Locations' },
    { href: 'faqs',                  icon: 'helpCircle',   label: 'FAQs' },
    { href: 'terms-and-conditions',  icon: 'fileText',     label: 'Terms & Conditions' },
    { href: 'privacy-policy',        icon: 'shield',       label: 'Privacy Policy' },
    { href: 'contact-information',   icon: 'messageCircle',label: 'Contact Information' },
  ]},
  { id: 'reports', icon: 'bars', label: 'Reports', items: [
    { href: 'reports',               icon: 'bars',      label: 'Reports Hub' },
  ]},
  { id: 'system', icon: 'wrench', label: 'System', items: [
    { href: 'settings',              icon: 'settings',  label: 'Settings' },
    { href: 'databases',             icon: 'database',  label: 'Database Management' },
    { href: 'core-banking',          icon: 'database',  label: 'Core Banking' },
    { href: 'migrations',            icon: 'swap',      label: 'Migrations' },
    { href: 'backups',               icon: 'save',      label: 'Backups' },
  ]},
  { id: 'administration', icon: 'shield', label: 'Administration', items: [
    { href: 'admin-users',           icon: 'users',       label: 'Admin Users' },
    { href: 'roles',                 icon: 'shield',      label: 'Roles' },
    { href: 'login-attempts',        icon: 'shieldAlert', label: 'Login Attempts' },
    { href: 'audit-logs',            icon: 'fileText',    label: 'Audit Logs' },
    { href: 'third-party',           icon: 'key',         label: 'Third-Party API' },
    { href: 'approvals',             icon: 'fileCheck',   label: 'Approvals' },
    { href: 'approval-levels',       icon: 'settings',    label: 'Approval Levels' },
    { href: 'services-monitor',      icon: 'activity',    label: 'Services Monitor' },
  ]},
];

const DASHBOARD_STATS = [
  { key: 'activeSessions',    label: 'Active Sessions',        value: 318,     icon: 'activity', color: '#3b82f6' },
  { key: 'totalMobileUsers',  label: 'Total Mobile Users',     value: 42318,   icon: 'users',    color: '#f59e0b', pending: 12 },
  { key: 'totalAccounts',     label: 'Total Accounts',         value: 51246,   icon: 'card',     color: '#f59e0b' },
  { key: 'totalDevices',      label: 'Total Devices',          value: 39504,   icon: 'smartphone', color: '#f59e0b' },
  { key: 'registrations',     label: 'Registration Requests',  value: 1284,    icon: 'user',     color: '#f59e0b', pending: 47 },
  { key: 'checkbooks',        label: 'Checkbook Requests',     value: 627,     icon: 'fileCheck',color: '#f59e0b', pending: 18 },
  { key: 'billers',           label: 'Biller Transactions',    value: 18459,   icon: 'receipt',  color: '#f59e0b', completed: 17302 },
  { key: 'loginAttempts',     label: 'Login Attempts',         value: 5821,    icon: 'alertCircle', color: '#f59e0b' },
];

const USERS = [
  { id:1, name:'Mphatso Banda',       email:'mphatso.banda@fdh.com',   accounts:3, lastLogin:'2026-01-12 09:14', status:'ACTIVE' },
  { id:2, name:'Tendai Phiri',        email:'tendai.phiri@fdh.com',    accounts:1, lastLogin:'2026-01-12 08:51', status:'ACTIVE' },
  { id:3, name:'Chimwemwe Nyirenda',  email:'c.nyirenda@kuhes.ac.mw',  accounts:2, lastLogin:'2026-01-11 22:30', status:'PENDING_VERIFICATION' },
  { id:4, name:'Limbani Mhango',      email:'limbani.m@gmail.com',     accounts:2, lastLogin:'2026-01-10 17:02', status:'USER_LOCKED' },
  { id:5, name:'Yamikani Chirwa',     email:'y.chirwa@fdh.com',        accounts:4, lastLogin:'2026-01-12 11:00', status:'ACTIVE' },
  { id:6, name:'Tawonga Gondwe',      email:'tawonga.g@gmail.com',     accounts:1, lastLogin:'2026-01-09 14:22', status:'ACTIVE' },
  { id:7, name:'Madalitso Kachepa',   email:'madalitso.k@hotmail.com', accounts:2, lastLogin:'2026-01-08 19:18', status:'BLOCKED' },
  { id:8, name:'Lonjezo Mwale',       email:'lonjezo@fdh.com',         accounts:1, lastLogin:'2026-01-12 07:44', status:'ACTIVE' },
  { id:9, name:'Thoko Kunje',         email:'thoko.kunje@fdh.com',     accounts:3, lastLogin:'2026-01-11 16:55', status:'PENDING_VERIFICATION' },
  { id:10, name:'Mwayi Khumbanyiwa',  email:'mwayi.k@gmail.com',       accounts:2, lastLogin:'2026-01-12 10:08', status:'ACTIVE' },
];

const TRANSACTIONS = [
  { id:1, reference:'TXN-26011200-A91F7-BC3D', status:'COMPLETED',           type:'Transfer', transferType:'FDH Bank',       from:'9001-3344-8821', to:'9001-7723-1180', amount:'42,500.00 MWK', createdAt:'2026-01-12 10:22' },
  { id:2, reference:'TXN-26011200-X02C4-FF11', status:'PENDING_APPROVAL',    type:'Transfer', transferType:'External Bank',  from:'9001-3344-8821', to:'5500-9911-0040', amount:'1,250,000.00 MWK', createdAt:'2026-01-12 10:09' },
  { id:3, reference:'TXN-26011200-D44A1-9C00', status:'FAILED_OTP',          type:'Transfer', transferType:'FDH Wallet',     from:'9001-7723-1180', to:'+265 991 230 044', amount:'15,000.00 MWK', createdAt:'2026-01-12 09:51' },
  { id:4, reference:'TXN-26011200-T11B9-2DC1', status:'COMPLETED',           type:'Bill Pay', transferType:'External Bank',  from:'9001-2200-7700', to:'ESCOM-99001284',     amount:'8,420.00 MWK', createdAt:'2026-01-12 09:37' },
  { id:5, reference:'TXN-26011200-Q98C5-110F', status:'COMPLETED',           type:'Transfer', transferType:'FDH Bank',       from:'9001-4400-1199', to:'9001-3344-8821', amount:'320.00 MWK',    createdAt:'2026-01-12 09:18' },
  { id:6, reference:'TXN-26011200-R71E2-04DD', status:'CANCELLED',           type:'Transfer', transferType:'External Wallet',from:'9001-3344-8821', to:'+265 888 102 947', amount:'5,000.00 MWK',  createdAt:'2026-01-12 09:02' },
  { id:7, reference:'TXN-26011200-K55B8-AAB2', status:'PENDING',             type:'Transfer', transferType:'FDH Bank',       from:'9001-7723-1180', to:'9001-2200-7700', amount:'2,200.00 MWK',  createdAt:'2026-01-12 08:44' },
  { id:8, reference:'TXN-26011200-Y22A6-7711', status:'COMPLETED',           type:'Bill Pay', transferType:'External Bank',  from:'9001-2200-7700', to:'WATER-30019',        amount:'1,180.00 MWK',  createdAt:'2026-01-12 08:11' },
];

const APPROVALS = [
  { id:'AP-01', reference:'TXN-26011200-X02C4-FF11', type:'TRANSACTION', amount:'1,250,000.00 MWK', requestedBy:'Mphatso Banda',  requestedAt:'2026-01-12 10:09', level:'L2 · 1 of 2', status:'PENDING_APPROVAL' },
  { id:'AP-02', reference:'CB-9001-2200-7700',       type:'CHECKBOOK',   amount:'—',                 requestedBy:'Tendai Phiri',    requestedAt:'2026-01-12 09:48', level:'L1 · 1 of 1', status:'PENDING_APPROVAL' },
  { id:'AP-03', reference:'RR-2026-001284',          type:'REGISTRATION',amount:'—',                 requestedBy:'Limbani Mhango',  requestedAt:'2026-01-11 21:30', level:'L1 · 1 of 1', status:'APPROVED' },
  { id:'AP-04', reference:'TXN-26011200-W11Z3-CC22', type:'TRANSACTION', amount:'780,000.00 MWK',    requestedBy:'Yamikani Chirwa', requestedAt:'2026-01-11 18:14', level:'L2 · 2 of 2', status:'APPROVED' },
  { id:'AP-05', reference:'RR-2026-001195',          type:'REGISTRATION',amount:'—',                 requestedBy:'Thoko Kunje',     requestedAt:'2026-01-11 14:42', level:'L1 · 1 of 1', status:'REJECTED' },
];

Object.assign(window, { NAV_SECTIONS, DASHBOARD_STATS, USERS, TRANSACTIONS, APPROVALS });
