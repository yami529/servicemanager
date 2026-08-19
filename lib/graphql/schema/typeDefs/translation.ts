import { gql } from "graphql-tag";

export const translationTypeDefs = gql`
  type Language {
    id: ID!
    code: String!
    name: String!
    isSystem: Boolean!
    isDefault: Boolean!
    isActive: Boolean!
    createdAt: String!
  }

  type TranslationOverride {
    id: ID!
    key: String!
    locale: String!
    value: String!
    isSystem: Boolean!
    updatedAt: String!
  }

  type TranslationUpdatePayload {
    key: String!
    locale: String!
    value: String
  }

  type Query {
    languages: [Language!]! @auth(type: PUBLIC)
    translationOverrides(locale: String!): [TranslationOverride!]! @auth(type: PUBLIC)
    allTranslationOverrides: [TranslationOverride!]! @auth(type: PUBLIC)
  }

  type Mutation {
    addLanguage(code: String!, name: String!): Language! @auth(type: ADMIN)
    updateLanguage(code: String!, name: String, isActive: Boolean): Language! @auth(type: ADMIN)
    deleteLanguage(code: String!): Boolean! @auth(type: ADMIN)
    updateTranslationOverride(key: String!, locale: String!, value: String!): TranslationOverride! @auth(type: ADMIN)
    resetTranslationOverride(key: String!, locale: String!): Boolean! @auth(type: ADMIN)
  }

  type Subscription {
    translationUpdated: TranslationUpdatePayload! @auth(type: PUBLIC)
  }
`;
