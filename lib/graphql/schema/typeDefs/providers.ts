export const providersTypeDefs = `#graphql
  """
  Supported core-banking regions. Values are lowercase to match the
  internal Region union type (see lib/config/region-config.ts).
  """
  enum Region {
    malawi
    mozambique
  }

  type ProviderPrefix {
    id: ID!
    prefix: String!
    minLength: Int
    maxLength: Int
    isActive: Boolean!
  }

  type Provider {
    id: ID!
    region: String!
    mno: String!
    displayName: String!
    hasAirtimeApi: Boolean!
    isActive: Boolean!
    sortOrder: Int!
    prefixes: [ProviderPrefix!]!
  }

  extend type Query {
    """
    Active MNO providers for a region, ordered by sortOrder. Used by the
    mobile app to populate the airtime provider picker.
    """
    availableProviders(region: Region!): [Provider!]! @auth(type: EITHER)
  }
`;
