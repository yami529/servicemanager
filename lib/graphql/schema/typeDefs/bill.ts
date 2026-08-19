export const billTypeDefs = `#graphql
  type Bill {
    id: String!
    name: String!
    slug: String!
    suspenseAccount: String!
    baseUrl: String!
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  input CreateBillInput {
    name: String!
    slug: String!
    suspenseAccount: String!
    baseUrl: String!
  }

  input UpdateBillInput {
    name: String
    slug: String
    suspenseAccount: String
    baseUrl: String
  }

  extend type Query {
    bills: [Bill!]! @auth(type: EITHER)
    bill(id: String!): Bill @auth(type: EITHER)
  }

  extend type Mutation {
    createBill(input: CreateBillInput!): Bill! @auth(type: ADMIN)
    updateBill(id: String!, input: UpdateBillInput!): Bill! @auth(type: ADMIN)
    deleteBill(id: String!): Boolean! @auth(type: ADMIN)
  }
`;
