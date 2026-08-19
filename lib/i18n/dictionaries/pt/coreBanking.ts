export const coreBanking = {
  connections: {
    title: "Conexões de core banking",
    subtitle: "Gerir conexões aos serviços de core banking",
    columns: {
      name: "Nome",
      username: "Nome de utilizador",
      baseUrl: "URL base",
      status: "Estado",
      lastTest: "Último teste",
      createdAt: "Criado em",
      actions: "Ações",
    },
    lastTest: {
      never: "Nunca",
      ok: "OK",
      failed: "Falhou",
    },
    actions: {
      test: "Testar",
      details: "Detalhes",
      newConnection: "Nova conexão",
    },
    test: {
      success: "A conexão de core banking está acessível",
      failed: "O teste de core banking falhou",
      error: "Falha ao testar a conexão de core banking",
    },
    searchPlaceholder: "Procurar conexões de core banking",
  },
  connectionDetail: {
    notFound: "Conexão não encontrada",
    fields: {
      username: "Nome de utilizador",
      baseUrl: "URL base",
      status: "Estado",
      lastTest: "Último teste",
      createdAt: "Criado em",
      updatedAt: "Atualizado em",
    },
    actions: {
      test: "Testar",
      edit: "Editar",
    },
    test: {
      success: "A conexão de core banking está acessível",
      failed: "O teste de core banking falhou",
      error: "Falha ao testar a conexão de core banking",
    },
    endpoints: {
      title: "Endpoints",
      subtitle:
        "Configurar endpoints de serviços de core banking para esta conexão",
      columns: {
        name: "Nome",
        method: "Método",
        path: "Caminho",
        status: "Estado",
        actions: "Ações",
      },
      actions: {
        test: "Testar",
        edit: "Editar",
        add: "Adicionar endpoint",
      },
      searchPlaceholder: "Procurar endpoints",
      emptyState: "Ainda não existem endpoints configurados.",
    },
  },
}
