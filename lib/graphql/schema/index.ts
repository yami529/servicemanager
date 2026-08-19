import { makeExecutableSchema } from "@graphql-tools/schema";
import { typeDefs } from "./typeDefs/index";
import { resolvers } from "./resolvers";
import { authDirectivePlugin, validateAuthDirectives } from "@/lib/graphql/plugins/auth-directive-plugin";

const baseSchema = makeExecutableSchema({
  typeDefs,
  resolvers,
});

const schemaWithAuth = authDirectivePlugin(baseSchema);
validateAuthDirectives(schemaWithAuth);

export const schema = schemaWithAuth;
