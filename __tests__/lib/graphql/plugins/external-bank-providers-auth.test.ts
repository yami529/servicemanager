// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeExecutableSchema } from "@graphql-tools/schema";
import { GraphQLSchema, parse, execute } from "graphql";
import { authDirectivePlugin, validateAuthDirectives } from "@/lib/graphql/plugins/auth-directive-plugin";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    externalBank: {
      findMany: vi.fn().mockResolvedValue([
        { id: "1", name: "Standard Bank", code: "SB", type: "BANK" },
      ]),
    },
  },
}));

// Uses the REAL production SDL (lib/graphql/schema/typeDefs) so this test
// verifies the actual @auth directive on these fields, not a hand-copied
// stand-in. externalBanks/externalBankProviders/externalWalletProviders are
// queried both by the mobile app (a customer picking their own bank/wallet
// to link a beneficiary) and by several admin panel pages (beneficiary
// create/edit for mobile-banking and wallet users, and the Forms builder's
// field-type preview). @auth(type: MOBILE_USER) rejected admin-authenticated
// requests outright, which is what actually happened: the Forms detail
// page's GET_PROVIDERS query got UNAUTHENTICATED, which tripped the global
// Apollo error link's auth-error handling and bounced the admin to the
// login page (and from there, back to the dashboard).
//
// typeDefs are plain template-literal strings with no service imports, so
// importing the real, full SDL here (unlike the real resolvers, which pull
// in the whole app's dependency graph) is cheap and side-effect-free.
async function loadRealTypeDefs(): Promise<any> {
  const { typeDefs } = await import("@/lib/graphql/schema/typeDefs/index");
  return typeDefs;
}

async function loadResolvers() {
  const { externalBanksResolvers } = await import("@/lib/graphql/schema/resolvers/externalBanks");
  return externalBanksResolvers;
}

function buildSchema(typeDefs: any, resolvers: any): GraphQLSchema {
  // Only Query.externalBank* need real resolvers for these tests; every
  // other field on the real schema keeps its default resolver, which is
  // never invoked since we don't query anything else.
  const base = makeExecutableSchema({
    typeDefs,
    resolvers: { Query: resolvers.Query },
  });
  const withAuth = authDirectivePlugin(base);
  validateAuthDirectives(withAuth);
  return withAuth;
}

function makeContext(overrides: any = {}) {
  return {
    userId: undefined,
    adminUserId: undefined,
    mobileUser: undefined,
    adminUser: undefined,
    loaders: {},
    ...overrides,
  };
}

describe("externalBanks / externalBankProviders / externalWalletProviders auth", () => {
  let schema: GraphQLSchema;

  beforeEach(async () => {
    vi.clearAllMocks();
    schema = buildSchema(await loadRealTypeDefs(), await loadResolvers());
  });

  it("an admin-authenticated request can read externalBankProviders", async () => {
    const result = await execute({
      schema,
      document: parse("{ externalBankProviders { id name } }"),
      contextValue: makeContext({ adminUserId: 1 }),
    });

    expect(result.errors).toBeUndefined();
    expect((result.data?.externalBankProviders as any[])?.[0]?.name).toBe("Standard Bank");
  });

  it("a mobile-user-authenticated request can still read externalBankProviders", async () => {
    const result = await execute({
      schema,
      document: parse("{ externalBankProviders { id name } }"),
      contextValue: makeContext({ mobileUser: { id: 42 } }),
    });

    expect(result.errors).toBeUndefined();
  });

  it("rejects a request with neither an admin nor a mobile session", async () => {
    const result = await execute({
      schema,
      document: parse("{ externalBankProviders { id name } }"),
      contextValue: makeContext(),
    });

    expect(result.errors?.[0]?.extensions?.code).toBe("UNAUTHENTICATED");
  });
});
