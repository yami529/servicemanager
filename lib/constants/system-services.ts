import { TransferType } from "@prisma/client";

export const SYSTEM_SERVICES = [
  {
    id: "t24",
    name: "T24 Core Banking",
    methods: [
      {
        id: "validate_account",
        name: "Validate Account",
        description: "Verify account existence and status",
        params: [
          { name: "accountNumber", label: "Account Number", type: "string", required: true }
        ],
        output: ["holderName", "currency", "status", "balance"],
        triggerEndpoint: "/api/workflow/validate-account"
      },
      {
        id: "get_balance",
        name: "Get Balance",
        description: "Retrieve account balance",
        params: [
          { name: "accountNumber", label: "Account Number", type: "string", required: true }
        ],
        output: ["workingBalance", "ledgerBalance", "currency"]
      },
    ]
  },
  {
    id: "account_enrichment",
    name: "Account Enrichment",
    methods: [
      {
        id: "enrich_profile",
        name: "Enrich Profile",
        description: "Get full customer profile from KYU",
        params: [
          { name: "customerId", label: "Customer ID", type: "string", required: true }
        ],
        output: ["fullName", "kycLevel", "riskRating", "segment"]
      }
    ]
  },
  {
    id: "airtime",
    name: "Airtime Service",
    methods: [
      {
        id: "validate_number",
        name: "Validate Phone Number",
        description: "Check if number is valid for topup",
        params: [
          { name: "msisdn", label: "Phone Number", type: "string", required: true },
          { 
            name: "provider", 
            label: "Provider", 
            type: "string",
            options: [
              { value: "AIRTEL", label: "Airtel" },
              { value: "TNM", label: "TNM" }
            ]
          }
        ],
        output: ["isValid", "provider", "isPrepaid"]
      }
    ]
  },
  {
    id: "billers",
    name: "Standard Billers",
    methods: [
      {
        id: "account_lookup",
        name: "Account Lookup",
        description: "Look up account details from a configured biller endpoint",
        params: [
          { name: "accountNumber", label: "Account Number", type: "string", required: true }
        ],
        output: ["accountName", "accountNumber", "balance", "status"]
      }
    ]
  }
];

export const STEP_TYPES = [
  { value: "FORM", label: "📝 Form", description: "Display a form" },
  { value: "API_CALL", label: "🌐 API Call", description: "Make an API request" },
  { value: "VALIDATION", label: "✅ Validation", description: "Validate data" },
  { value: "CONFIRMATION", label: "⚠️ Confirmation", description: "Ask for confirmation" },
  { value: "DISPLAY", label: "📄 Display", description: "Show information" },
  { value: "REDIRECT", label: "🔄 Redirect", description: "Navigate to another screen" },
  { value: "OTP", label: "🔐 OTP", description: "Send and validate One-Time Password" },
  { value: "POST_TRANSACTION", label: "💸 Post Transaction", description: "Post transaction to core banking" },
  { value: "BILL_TRANSACTION", label: "🧾 Pay Bill", description: "Payment to utility/service provider" },
];

export const TRANSACTION_TYPES = [
  { value: "DEBIT", label: "Debit", description: "Debit an account" },
  { value: "CREDIT", label: "Credit", description: "Credit an account" },
  { value: "TRANSFER", label: "Transfer (Generic)", description: "Transfer between accounts" },
  { value: "WALLET_TRANSFER", label: "Wallet Transfer (Generic)", description: "Transfer between wallets" },
  { value: "FDH_BANK", label: "FDH Bank Transfer", description: "Internal transfer within FDH" },
  { value: "EXTERNAL_BANK", label: "External Bank Transfer", description: "Transfer to other banks" },
  { value: "FDH_WALLET", label: "FDH Wallet Transfer", description: "Transfer to FDH Wallet" },
  { value: "EXTERNAL_WALLET", label: "External Wallet Transfer", description: "Transfer to other mobile money wallets" },
  { value: "SELF", label: "Self Transfer", description: "Transfer between own accounts" },
];

