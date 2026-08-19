"use client";

import { ApolloClient, InMemoryCache, from, split } from "@apollo/client";
import { createUploadLink } from "apollo-upload-client";
import { onError } from "@apollo/client/link/error";
import { getMainDefinition } from "@apollo/client/utilities";
import { ApolloLink, Operation, FetchResult, Observable } from "@apollo/client";
import { print } from "graphql";
import { createClient } from "graphql-sse";

// Expected business-condition codes that should not be logged as errors
const EXPECTED_GRAPHQL_CODES = new Set([
  "APPROVAL_REQUIRED",
  "ENTITY_LOCKED",
]);

// Error handling link
const errorLink = onError(({ graphQLErrors, networkError }) => {
  let isAuthError = false;

  if (graphQLErrors) {
    graphQLErrors.forEach(({ message, locations, path, extensions }) => {
      const code = extensions?.code as string | undefined;

      // Check for authentication errors
      if (code === "UNAUTHENTICATED") {
        isAuthError = true;
      }

      // Don't spam console with expected business conditions
      if (code && EXPECTED_GRAPHQL_CODES.has(code)) {
        return;
      }

      // Don't spam console with complexity limit errors - these are expected
      if (message.includes("complexity limit")) {
        return;
      }

      console.error(
        `[GraphQL error]: Message: ${message}, Code: ${code}, Path: ${path}`
      );
    });
  }

  if (networkError) {
    console.error(`[Network error]: ${networkError}`);
    if ("statusCode" in networkError && networkError.statusCode === 401) {
      isAuthError = true;
    }
  }

  // Handle logout on authentication error
  if (isAuthError && typeof window !== "undefined") {
    // Use a small delay to allow other error handlers to run if needed
    setTimeout(() => {
      // Clear any local user data if necessary
      // Note: AuthProvider state will be cleared upon page reload
      
      const pathname = window.location.pathname;
      const isPublicAuthRoute = 
        pathname.startsWith("/login") || 
        pathname.startsWith("/reset-password") || 
        pathname.startsWith("/forgot-password") || 
        pathname.startsWith("/setup-password") ||
        pathname.startsWith("/force-change-password");

      // Prevent multiple redirects and loops on public auth routes
      if (!isPublicAuthRoute) {
        window.location.href = `/login?redirect=${encodeURIComponent(pathname)}`;
      }
    }, 500);
  }
});

const uploadLink = createUploadLink({
  uri: "/api/graphql",
  credentials: "include",
  headers: {
    "apollo-require-preflight": "true",
  },
  // Enable batching to combine multiple queries into one request
  fetchOptions: {
    next: { revalidate: 0 }, // Disable Next.js cache for real-time data
  },
});

const sseClient = createClient({
  url: "/api/graphql/stream",
  credentials: "include",
  // Share one SSE connection across all subscriptions. Without this, each
  // useSubscription hook opens its own POST → full auth + context creation.
  singleConnection: true,
  // Open the connection when the first subscriber registers, close when the last one leaves.
  lazy: true,
});

const sseLink = new ApolloLink((operation: Operation) => {
  return new Observable((sink) => {
    const unsubscribe = sseClient.subscribe(
      {
        ...operation,
        query: print(operation.query),
      },
      {
        next: (result) => {
          sink.next(result as FetchResult);
        },
        complete: () => {
          sink.complete();
        },
        error: (err) => {
          console.error(`[SSE-Link] ❌ Error in: ${operation.operationName}`, err);
          sink.error(err);
        },
      }
    );

    return () => {
      unsubscribe();
    };
  });
});

const splitLink = split(
  ({ query }) => {
    const definition = getMainDefinition(query);
    return (
      definition.kind === "OperationDefinition" &&
      definition.operation === "subscription"
    );
  },
  sseLink,
  uploadLink as any
);

export const apolloClient = new ApolloClient({
  link: from([errorLink, splitLink]),
  cache: new InMemoryCache({
    typePolicies: {
      Query: {
        fields: {
          // Configure pagination for list queries
          dbConnections: {
            merge(existing, incoming) {
              return incoming;
            },
          },
          adminWebUsers: {
            merge(existing, incoming) {
              return incoming;
            },
          },
          mobileUsers: {
            merge(existing, incoming) {
              return incoming;
            },
          },
        },
      },
    },
  }),
  // Enable query deduplication
  defaultOptions: {
    watchQuery: {
      fetchPolicy: "cache-and-network",
      nextFetchPolicy: "cache-first",
      errorPolicy: "all",
    },
    query: {
      fetchPolicy: "cache-first",
      errorPolicy: "all",
    },
    mutate: {
      errorPolicy: "all",
    },
  },
});
