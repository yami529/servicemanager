export const walletTierTypeDefs = `#graphql
  type WalletTier {
    id: Int!
    name: String!
    position: Int!
    isDefault: Boolean!
    
    allowSelfRegistration: Boolean!
    allowSelfUpgradeTo: Boolean!
    
    minimumBalance: Float!
    maximumBalance: Float!
    
    minTransactionAmount: Float!
    maxTransactionAmount: Float!
    dailyTransactionLimit: Float!
    monthlyTransactionLimit: Float!
    
    createdAt: DateTime!
    updatedAt: DateTime!
    
    walletUsersCount: Int!
    extraRequirements: [WalletTierExtraRequirement!]!
    approvalLock: EntityLock
  }
  
  type WalletTierExtraRequirement {
    id: Int!
    walletTierId: Int!
    formId: ID!
    position: Int!
    form: Form
  }
  
  type KycFormSubmission {
    id: ID!
    formId: ID!
    formName: String!
    position: Int!
    responses: JSON!
    isStale: Boolean!
    formUpdatedAt: DateTime!
    createdAt: DateTime!
    updatedAt: DateTime!
  }
  
  type MobileUserKYC {
    id: Int!
    mobileUserId: Int!
    user: MobileUser
    
    walletTierId: Int
    walletTier: WalletTier
    
    dateOfBirth: DateTime
    occupation: String
    employerName: String
    sourceOfFunds: String
    idNumber: String
    idImage: String
    
    kycComplete: Boolean!
    kycVerifiedAt: DateTime
    
    nrbValidation: Boolean
    nrbResponseCode: Int
    nrbResponseMessage: String
    nrbStatus: String
    nrbStatusReason: String
    
    formSubmissions: [KycFormSubmission!]!
    missingExtraRequirements: [WalletTierExtraRequirement!]!
    
    createdAt: DateTime!
    updatedAt: DateTime!
  }
  
  input CreateWalletTierInput {
    name: String!
    position: Int!
    isDefault: Boolean
    
    allowSelfRegistration: Boolean
    allowSelfUpgradeTo: Boolean
    
    minimumBalance: Float!
    maximumBalance: Float!
    
    minTransactionAmount: Float!
    maxTransactionAmount: Float!
    dailyTransactionLimit: Float!
    monthlyTransactionLimit: Float!
    
    extraRequirementIds: [ID!]
  }
  
  input UpdateWalletTierInput {
    name: String
    position: Int
    isDefault: Boolean
    
    allowSelfRegistration: Boolean
    allowSelfUpgradeTo: Boolean
    
    minimumBalance: Float
    maximumBalance: Float
    
    minTransactionAmount: Float
    maxTransactionAmount: Float
    dailyTransactionLimit: Float
    monthlyTransactionLimit: Float
    
    extraRequirementIds: [ID!]
  }
  
  input UpdateMobileUserKYCInput {
    dateOfBirth: DateTime
    occupation: String
    employerName: String
    sourceOfFunds: String
    idNumber: String
    idImage: String
    walletTierId: Int
  }
  
  extend type Query {
    walletTiers: [WalletTier!]! @auth(type: EITHER)
    walletTier(id: Int!): WalletTier @auth(type: EITHER)
    defaultWalletTier: WalletTier @auth(type: EITHER)
    
    mobileUserKYC(mobileUserId: Int!): MobileUserKYC @auth(type: ADMIN, resource: "wallet", action: "read")
  }
  
  extend type Mutation {
    createWalletTier(input: CreateWalletTierInput!): WalletTier! @auth(type: ADMIN, resource: "wallet", action: "create")
    updateWalletTier(id: Int!, input: UpdateWalletTierInput!): WalletTier! @auth(type: ADMIN, resource: "wallet", action: "update")
    deleteWalletTier(id: Int!): Boolean! @auth(type: ADMIN, resource: "wallet", action: "delete")
    reorderWalletTiers(positions: [TierPositionInput!]!): [WalletTier!]! @auth(type: ADMIN, resource: "wallet", action: "update")
    
    updateMobileUserKYC(mobileUserId: Int!, input: UpdateMobileUserKYCInput!): MobileUserKYC! @auth(type: ADMIN, resource: "wallet", action: "update")
    upgradeWalletUserTier(mobileUserId: Int!, newTierId: Int!): MobileUserKYC! @auth(type: ADMIN, resource: "wallet", action: "update")
    submitKycExtraRequirements(mobileUserId: Int!, formId: ID!, responses: JSON!): MobileUserKYC! @auth(type: ADMIN, resource: "wallet", action: "update")
  }
  
  input TierPositionInput {
    id: Int!
    position: Int!
  }
`;
