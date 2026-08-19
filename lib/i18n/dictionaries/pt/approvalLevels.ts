export const approvalLevels = {
  title: "Níveis de Aprovação",
  subtitle: "Configure o número de níveis de aprovação e tempos de expiração para várias operações do sistema.",
  columns: {
    operationType: "Tipo de Operação",
    requiredLevels: "Níveis Necessários",
    expiryHours: "Expiração (Horas)",
    status: "Estado",
    lastUpdated: "Última Atualização",
  },
  dialogs: {
    editTitle: "Editar Configuração de Aprovação",
    editDescription: "Ajustar definições para",
    requiredLevelsLabel: "Níveis de Aprovação Necessários",
    requiredLevelsHint: "Número de aprovadores independentes necessários antes da execução da ação.",
    expiryHoursLabel: "Tempo de Expiração (Horas)",
    expiryHoursHint: "Quanto tempo o pedido permanece válido para aprovação.",
    activeStatusLabel: "Estado Ativo",
    activeStatusHint: "Ativar ou desativar o fluxo maker-checker para esta operação.",
  },
  status: {
    active: "Ativo",
    disabled: "Desativado",
  },
}
