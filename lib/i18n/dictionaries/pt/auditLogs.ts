export const auditLogs = {
  title: "Registos de Auditoria",
  subtitle: "Rastrear e monitorizar todas as atividades do sistema",
  trail: "Trilho de Auditoria",
  loading: "A carregar registos de auditoria...",
  noLogs: "Nenhum registo de auditoria encontrado",
  noLogsDesc: "Os registos aparecerão aqui assim que forem executadas ações no sistema",
  errorLoading: "Não foi possível carregar os registos de auditoria. O MongoDB pode estar indisponível.",
  searchPlaceholder: "Pesquisar por ação, utilizador ou entidade...",
  retention: "Retenção",
  daysCount: "{count} dias",
  stats: {
    total: "Total de Registos",
    today: "Hoje",
    shown: "Exibidos",
  },
  filters: {
    eventType: "Tipo de evento",
    allEvents: "Todos os Eventos",
    allStatus: "Todos os Estados",
  },
  eventTypes: {
    // Authentication
    "user.login": "Início de sessão",
    "user.logout": "Fim de sessão",
    "user.login_failed": "Falha no início de sessão",
    "user.locked": "Utilizador Bloqueado",
    "user.unlocked": "Utilizador Desbloqueado",

    // OTP
    "otp.sent": "OTP Enviado",
    "otp.verified": "OTP Verificado",
    "otp.failed": "OTP Falhou",
    "otp.expired": "OTP Expirado",

    // Passkey
    "passkey.registered": "Passkey Registado",
    "passkey.used": "Passkey Utilizado",
    "passkey.removed": "Passkey Removido",

    // Transactions
    "transaction.initiated": "Transação Iniciada",
    "transaction.pending": "Transação Pendente",
    "transaction.completed": "Transação Concluída",
    "transaction.failed": "Transação Falhou",
    "transaction.reversed": "Transação Revertida",
    "transaction.cancelled": "Transação Cancelada",
    "transfer.internal": "Transferência Interna",
    "transfer.external": "Transferência Externa",
    "transfer.wallet": "Transferência de Carteira",
    "airtime.purchase": "Compra de Recargas",
    "bill.payment": "Pagamento de Factura",

    // Account
    "account.balance_viewed": "Saldo Consultado",
    "account.statement_viewed": "Extrato Consultado",
    "account.details_viewed": "Detalhes da Conta Consultados",
    "account.linked": "Conta Associada",
    "account.unlinked": "Conta Desassociada",
    "account.primary_changed": "Conta Primária Alterada",
    "account.frozen": "Conta Congelada",
    "account.unfrozen": "Conta Descongelada",

    // Beneficiary
    "beneficiary.added": "Beneficiário Adicionado",
    "beneficiary.updated": "Beneficiário Atualizado",
    "beneficiary.removed": "Beneficiário Removido",

    // Profile
    "profile.updated": "Perfil Atualizado",
    "password.changed": "Palavra-passe Alterada",
    "pin.changed": "PIN Alterado",
    "notification.settings_changed": "Configurações de Notificação Alteradas",
    "alert.settings_changed": "Configurações de Alerta Alteradas",

    // Wallet
    "wallet.created": "Carteira Criada",
    "wallet.topup": "Recarga de Carteira",
    "wallet.withdrawal": "Levantamento de Carteira",
    "wallet.transfer": "Transferência de Carteira",
    "wallet.tier_upgraded": "Nível da Carteira Actualizado",

    // Scheduled Payments
    "scheduled.payment_created": "Pagamento Agendado Criado",
    "scheduled.payment_executed": "Pagamento Agendado Executado",
    "scheduled.payment_failed": "Pagamento Agendado Falhou",
    "scheduled.payment_cancelled": "Pagamento Agendado Cancelado",

    // Admin
    "admin.login": "Login Administrativo",
    "admin.logout": "Logout Administrativo",
    "admin.login_failed": "Login Administrativo Falhou",
    "admin.user_created": "Utilizador Admin Criado",
    "admin.user_updated": "Utilizador Admin Actualizado",
    "admin.user_deleted": "Utilizador Admin Eliminado",
    "admin.config_changed": "Configuração Alterada",
    "admin.registration_approved": "Registo Aprovado",
    "admin.registration_rejected": "Registo Rejeitado",
    "admin.account_frozen": "Conta Congelada (Admin)",
    "admin.account_unfrozen": "Conta Descongelada (Admin)",

    // Workflow
    "workflow.started": "Workflow Iniciado",
    "workflow.step_executed": "Passo do Workflow Executado",
    "workflow.completed": "Workflow Concluído",
    "workflow.failed": "Workflow Falhou",
    "workflow.cancelled": "Workflow Cancelado",

    // System
    "api.call": "Chamada API",
    "background.job_started": "Tarefa de Fundo Iniciada",
    "background.job_completed": "Tarefa de Fundo Concluída",
    "background.job_failed": "Tarefa de Fundo Falhou",
    "system.error": "Erro do Sistema",
    "system.backup_create": "Cópia de Segurança Criada",
    "system.backup_restore": "Cópia de Segurança Restaurada",
    "system.backup_delete": "Cópia de Segurança Eliminada",
    "system.backup_test": "Cópia de Segurança Testada",

    // Role
    "role.created": "Função Criada",
    "role.updated": "Função Actualizada",
    "role.deleted": "Função Eliminada",

    // Cardless Withdrawal
    "cardless_withdrawal.generated": "Levantamento Sem Cartão Gerado",
    "cardless_withdrawal.claimed": "Levantamento Sem Cartão Reivindicado",
    "cardless_withdrawal.expired": "Levantamento Sem Cartão Expirado",
    "cardless_withdrawal.cancelled": "Levantamento Sem Cartão Cancelado",

    // Approval
    "approval.requested": "Aprovação Solicitada",
    "approval.granted": "Aprovação Concedida",
    "approval.denied": "Aprovação Negada",
    "approval.executed": "Aprovação Executada",
    "approval.cancelled": "Aprovação Cancelada",
    "approval.expired": "Aprovação Expirada",

    UNKNOWN: "Evento Desconhecido",
  },
}
