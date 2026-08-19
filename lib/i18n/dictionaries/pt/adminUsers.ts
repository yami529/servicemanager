export const adminUsers = {
  title: "Utilizadores de administração",
  subtitle: "Gerir contas de administrador para o Painel de Administração do Banco FDH",
  searchPlaceholder: "Pesquisar utilizadores de administração...",
  actions: {
    addAdminUser: "Adicionar utilizador admin",
    createUser: "Criar utilizador",
    saveRole: "Guardar função",
    assignRole: "Atribuir função",
  },
  columns: {
    identifier: "Identificador",
    email: "Email",
    name: "Nome",
    status: "Estado",
    createdAt: "Criado em",
  },
  dialogs: {
    addUser: {
      title: "Adicionar utilizador admin",
      description: "Um link de configuração seguro será enviado para o email do utilizador. Eles irão definir a sua própria palavra-passe.",
      nameLabel: "Nome completo",
      emailLabel: "Endereço de email",
      roleLabel: "Função",
      superAdminOption: "Super administrador",
      roleHint: "Deixe como \"Super administrador\" para acesso total ao sistema",
      noteTitle: "Nota:",
      noteBody: "O utilizador receberá um link de configuração via email para criar a sua própria palavra-passe. O link expira em 48 horas.",
    },
    assignRole: {
      title: "Atribuir função",
      description: "Alterar a função de",
      roleLabel: "Função",
      selectRolePlaceholder: "Selecione uma função",
      currentRole: "Função atual:",
    },
    resetPassword: {
      title: "Redefinir palavra-passe",
      description: "Tem certeza que deseja redefinir a palavra-passe de",
      note: "Um link de redefinição seguro será enviado para o endereço de email deles. O link expirará em 24 horas.",
    },
  },
}
