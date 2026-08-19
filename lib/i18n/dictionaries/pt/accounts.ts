export const accounts = {
  title: "Contas",
  subtitle: "Todas as contas associadas aos utilizadores de mobile banking",
  totalCount: "({count} total)",
  searchPlaceholder: "Pesquisar por número de conta, titular, tipo...",
  noAccounts: "Nenhuma conta encontrada no sistema.",
  overview: {
    title: "Resumo da Conta",
    working: "Saldo Disponível",
    viewUser: "Ver Titular da Conta",
  },
  settings: {
    title: "Definições da Conta",
    primary: {
      title: "Conta Principal",
      desc: "Definir como conta principal do utilizador",
      alreadyPrimary: "Principal",
      setAsPrimary: "Definir como Principal",
    },
    status: {
      activateDesc: "Ativar acesso ao mobile banking",
      deactivateDesc: "Desativar acesso ao mobile banking",
    },
    sync: {
      title: "Sincronizar com T24",
      desc: "Atualizar dados da conta a partir do core banking",
      action: "Sincronizar",
    },
    remove: {
      title: "Remover Conta",
      desc: "Remover o acesso ao mobile banking",
    },
  },
  transactions: {
    load: "Carregar Transações",
    prompt: "Selecione um intervalo de datas e clique em Carregar Transações para ver o histórico.",
  },
  alerts: {
    title: "Alertas da Conta",
    saveSuccess: "Definições de alertas guardadas",
    saveFailed: "Falha ao guardar as definições de alertas",
    threshold: "Limite",
    lowBalance: {
      title: "Saldo Baixo",
      desc: "Alertar quando o saldo cair abaixo do limite",
    },
    largeTransaction: {
      title: "Transação Elevada",
      desc: "Alertar quando a transação ultrapassar o limite",
      debitOnly: "Apenas débitos",
    },
    suspicious: {
      title: "Atividade Suspeita",
      location: "Localização incomum (>100km)",
      failedLogins: "Múltiplas tentativas de autenticação falhadas",
      newDevice: "Transação a partir de novo dispositivo",
    },
    paymentReminders: {
      title: "Lembretes de Pagamento",
      oneWeek: "1 semana antes",
      threeDays: "3 dias antes",
      oneDay: "1 dia antes",
    },
    loginNotifications: {
      title: "Notificações de Sessão",
      every: "Cada sessão",
      newDevice: "Apenas novo dispositivo",
      newLocation: "Apenas nova localização",
    },
  },
}
