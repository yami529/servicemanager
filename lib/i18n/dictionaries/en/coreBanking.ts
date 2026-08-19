export const coreBanking = {
  connections: {
    title: "Core banking connections",
    subtitle: "Manage connections to core banking services",
    columns: {
      name: "Name",
      username: "Username",
      baseUrl: "Base URL",
      status: "Status",
      lastTest: "Last test",
      createdAt: "Created at",
      actions: "Actions",
    },
    lastTest: {
      never: "Never",
      ok: "OK",
      failed: "Failed",
    },
    actions: {
      test: "Test",
      details: "Details",
      newConnection: "New connection",
    },
    test: {
      success: "Core banking connection is reachable",
      failed: "Core banking test failed",
      error: "Failed to test core banking connection",
    },
    searchPlaceholder: "Search core banking connections",
  },
  connectionDetail: {
    notFound: "Connection not found",
    fields: {
      username: "Username",
      baseUrl: "Base URL",
      status: "Status",
      lastTest: "Last test",
      createdAt: "Created at",
      updatedAt: "Updated at",
    },
    actions: {
      test: "Test",
      edit: "Edit",
    },
    test: {
      success: "Core banking connection is reachable",
      failed: "Core banking test failed",
      error: "Failed to test core banking connection",
    },
    endpoints: {
      title: "Endpoints",
      subtitle:
        "Configure core banking service endpoints for this connection",
      columns: {
        name: "Name",
        method: "Method",
        path: "Path",
        status: "Status",
        actions: "Actions",
      },
      actions: {
        test: "Test",
        edit: "Edit",
        add: "Add endpoint",
      },
      searchPlaceholder: "Search endpoints",
      emptyState: "No endpoints configured yet.",
    },
  },
}
