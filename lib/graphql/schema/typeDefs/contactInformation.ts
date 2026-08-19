export const contactInformationTypeDefs = `#graphql
  type ContactInformation {
    id: ID!
    supportPhone: String!
    supportEmail: String!
    whatsappNumber: String
    updatedAt: DateTime!
  }

  input UpdateContactInformationInput {
    supportPhone: String!
    supportEmail: String!
    whatsappNumber: String
  }

  extend type Query {
    contactInformation: ContactInformation @auth(type: PUBLIC)
  }

  extend type Mutation {
    updateContactInformation(input: UpdateContactInformationInput!): ContactInformation! @auth(type: ADMIN, resource: "contact_information", action: "update")
  }
`;
