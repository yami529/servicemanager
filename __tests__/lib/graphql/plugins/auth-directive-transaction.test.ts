import { describe, it, expect, vi, beforeEach } from 'vitest'
import { makeExecutableSchema } from '@graphql-tools/schema'
import { GraphQLSchema, parse, execute } from 'graphql'
import { authDirectivePlugin, validateAuthDirectives } from '@/lib/graphql/plugins/auth-directive-plugin'

const hasPermissionMock = vi.fn()

vi.mock('@/lib/auth/acl', () => ({
  hasPermission: (...args: any[]) => hasPermissionMock(...args),
}))

const typeDefs = `#graphql
  enum AuthType {
    PUBLIC
    MOBILE_USER
    ADMIN
    EITHER
  }

  directive @auth(type: AuthType!, resource: String, action: String) on FIELD_DEFINITION

  scalar Decimal
  scalar DateTime
  scalar JSON

  type ExchangeRate {
    id: ID!
    currency: String!
    buying: Float!
    selling: Float!
  }

  input CreateExchangeRateInput {
    currency: String!
    buying: Float!
    selling: Float!
  }

  input UpdateExchangeRateInput {
    buying: Float
    selling: Float
  }

  type T24Transaction {
    transactionId: ID!
  }

  type T24TransactionConnection {
    transactions: [T24Transaction!]!
    totalCount: Int!
    accountNumber: String!
    status: String!
  }

  type CreateTransactionResponse {
    success: Boolean!
    message: String!
  }

  type Query {
    accountTransactions(accountNumber: String!): T24TransactionConnection! @auth(type: EITHER)
  }

  type Mutation {
    retryTransaction(id: ID!): CreateTransactionResponse! @auth(type: ADMIN, resource: "transactions", action: "update")
    createExchangeRate(input: CreateExchangeRateInput!): ExchangeRate! @auth(type: ADMIN, resource: "exchange_rates", action: "update")
    updateExchangeRate(id: ID!, input: UpdateExchangeRateInput!): ExchangeRate! @auth(type: ADMIN, resource: "exchange_rates", action: "update")
    deleteExchangeRate(id: ID!): Boolean! @auth(type: ADMIN, resource: "exchange_rates", action: "update")
  }
`

const resolvers = {
  Query: {
    accountTransactions: () => ({
      transactions: [],
      totalCount: 0,
      accountNumber: '123',
      status: 'success',
    }),
  },
  Mutation: {
    retryTransaction: () => ({ success: true, message: 'retried' }),
    createExchangeRate: () => ({ id: '1', currency: 'USD', buying: 1, selling: 1 }),
    updateExchangeRate: () => ({ id: '1', currency: 'USD', buying: 1, selling: 1 }),
    deleteExchangeRate: () => true,
  },
}

function buildSchema(): GraphQLSchema {
  const base = makeExecutableSchema({ typeDefs, resolvers })
  const withAuth = authDirectivePlugin(base)
  validateAuthDirectives(withAuth)
  return withAuth
}

function makeContext(overrides: any = {}) {
  return {
    userId: undefined,
    adminUserId: undefined,
    mobileUser: undefined,
    adminUser: undefined,
    loaders: {},
    ...overrides,
  }
}

async function exec(schema: GraphQLSchema, query: string, context: any) {
  return execute({ schema, document: parse(query), contextValue: context })
}

describe('Transaction security auth directives', () => {
  let schema: GraphQLSchema

  beforeEach(() => {
    vi.clearAllMocks()
    schema = buildSchema()
  })

  describe('unauthenticated requests are rejected', () => {
    it('accountTransactions', async () => {
      const result = await exec(schema, '{ accountTransactions(accountNumber: "123") { status } }', makeContext())
      expect(result.errors?.[0]?.extensions?.code).toBe('UNAUTHENTICATED')
    })

    it('retryTransaction', async () => {
      const result = await exec(schema, 'mutation { retryTransaction(id: "1") { success } }', makeContext())
      expect(result.errors?.[0]?.extensions?.code).toBe('UNAUTHENTICATED')
    })

    it('createExchangeRate', async () => {
      const result = await exec(schema, 'mutation { createExchangeRate(input: { currency: "USD", buying: 1, selling: 1 }) { id } }', makeContext())
      expect(result.errors?.[0]?.extensions?.code).toBe('UNAUTHENTICATED')
    })

    it('updateExchangeRate', async () => {
      const result = await exec(schema, 'mutation { updateExchangeRate(id: "1", input: { buying: 1 }) { id } }', makeContext())
      expect(result.errors?.[0]?.extensions?.code).toBe('UNAUTHENTICATED')
    })

    it('deleteExchangeRate', async () => {
      const result = await exec(schema, 'mutation { deleteExchangeRate(id: "1") }', makeContext())
      expect(result.errors?.[0]?.extensions?.code).toBe('UNAUTHENTICATED')
    })
  })

  describe('admin with permission succeeds', () => {
    it('retryTransaction with transactions:update', async () => {
      hasPermissionMock.mockResolvedValue(true)
      const result = await exec(schema, 'mutation { retryTransaction(id: "1") { success } }', makeContext({ adminUserId: 1 }))
      expect(result.errors).toBeUndefined()
      expect((result.data?.retryTransaction as any).success).toBe(true)
      expect(hasPermissionMock).toHaveBeenCalledWith(1, 'transactions', 'update')
    })

    it('createExchangeRate with exchange_rates:update', async () => {
      hasPermissionMock.mockResolvedValue(true)
      const result = await exec(schema, 'mutation { createExchangeRate(input: { currency: "USD", buying: 1, selling: 1 }) { id } }', makeContext({ adminUserId: 1 }))
      expect(result.errors).toBeUndefined()
      expect((result.data?.createExchangeRate as any).id).toBe('1')
      expect(hasPermissionMock).toHaveBeenCalledWith(1, 'exchange_rates', 'update')
    })

    it('updateExchangeRate with exchange_rates:update', async () => {
      hasPermissionMock.mockResolvedValue(true)
      const result = await exec(schema, 'mutation { updateExchangeRate(id: "1", input: { buying: 1 }) { id } }', makeContext({ adminUserId: 1 }))
      expect(result.errors).toBeUndefined()
      expect((result.data?.updateExchangeRate as any).id).toBe('1')
      expect(hasPermissionMock).toHaveBeenCalledWith(1, 'exchange_rates', 'update')
    })

    it('deleteExchangeRate with exchange_rates:update', async () => {
      hasPermissionMock.mockResolvedValue(true)
      const result = await exec(schema, 'mutation { deleteExchangeRate(id: "1") }', makeContext({ adminUserId: 1 }))
      expect(result.errors).toBeUndefined()
      expect(result.data?.deleteExchangeRate).toBe(true)
      expect(hasPermissionMock).toHaveBeenCalledWith(1, 'exchange_rates', 'update')
    })
  })

  describe('admin without permission is rejected', () => {
    it('retryTransaction without transactions:update', async () => {
      hasPermissionMock.mockResolvedValue(false)
      const result = await exec(schema, 'mutation { retryTransaction(id: "1") { success } }', makeContext({ adminUserId: 1 }))
      expect(result.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    })

    it('createExchangeRate without exchange_rates:update', async () => {
      hasPermissionMock.mockResolvedValue(false)
      const result = await exec(schema, 'mutation { createExchangeRate(input: { currency: "USD", buying: 1, selling: 1 }) { id } }', makeContext({ adminUserId: 1 }))
      expect(result.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    })
  })

  describe('mobile authenticated request reaches accountTransactions resolver', () => {
    it('passes through for a mobile user', async () => {
      const result = await exec(
        schema,
        '{ accountTransactions(accountNumber: "123") { status } }',
        makeContext({ mobileUser: { id: 42 } })
      )
      expect(result.errors).toBeUndefined()
      expect((result.data?.accountTransactions as any).status).toBe('success')
    })
  })
})
