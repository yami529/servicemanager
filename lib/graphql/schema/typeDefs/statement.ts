export const statementTypeDefs = `#graphql
  enum StatementFormat {
    PDF
    EXCEL
    CSV
  }

  type StatementTransaction {
    date: String!
    valueDate: String!
    description: String!
    debit: Decimal
    credit: Decimal
    balance: Decimal!
    reference: String!
    narration: String
  }

  type AccountStatement {
    success: Boolean!
    transactions: [StatementTransaction!]!
    openingBalance: Decimal
    closingBalance: Decimal
    currency: String!
    message: String
    errorCode: String
  }

  type StatementRequestResult {
    success: Boolean!
    message: String!
    fileUrl: String
    jobId: String
  }

  extend type Query {
    getAccountStatement(
      accountNumber: String!
      startDate: String!
      endDate: String!
    ): AccountStatement! @auth(type: MOBILE_USER)
  }

  extend type Mutation {
    requestStatement(
      accountNumber: String!
      startDate: String!
      endDate: String!
      format: StatementFormat!
    ): StatementRequestResult! @auth(type: MOBILE_USER)
  }
`;
