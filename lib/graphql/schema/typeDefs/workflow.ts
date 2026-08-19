export const workflowTypeDefs = `#graphql
  enum WorkflowStepType {
    FORM
    API_CALL
    VALIDATION
    CONFIRMATION
    DISPLAY
    REDIRECT
    OTP
    POST_TRANSACTION
    BILL_TRANSACTION
  }

  enum StepExecutionMode {
    CLIENT_ONLY
    SERVER_SYNC
    SERVER_ASYNC
    SERVER_VALIDATION
  }

  enum TriggerTiming {
    BEFORE_STEP
    AFTER_STEP
    ON_NEXT
    IMMEDIATE
    BOTH
  }

  enum WorkflowExecutionStatus {
    PENDING
    IN_PROGRESS
    COMPLETED
    FAILED
    CANCELLED
  }

  type Workflow {
    id: ID!
    name: String!
    description: String
    isActive: Boolean!
    version: Int!
    config: JSON
    createdAt: DateTime!
    updatedAt: DateTime!
    steps: [WorkflowStep!]!
    screenPages: [AppScreenPageWorkflow!]!
    approvalLock: EntityLock
  }

  type WorkflowStep {
    id: ID!
    workflowId: String!
    type: WorkflowStepType!
    label: String!
    order: Int!
    config: JSON!
    validation: JSON
    isActive: Boolean!
    executionMode: StepExecutionMode!
    triggerTiming: TriggerTiming
    triggerEndpoint: String
    triggerConfig: JSON
    timeoutMs: Int
    retryConfig: JSON
    createdAt: DateTime!
    updatedAt: DateTime!
    workflow: Workflow!
    pendingApproval: ApprovalRequest
  }

  type WorkflowExecution {
    id: ID!
    workflowId: String!
    userId: String!
    sessionId: String!
    currentStepId: String
    status: WorkflowExecutionStatus!
    finalResult: JSON
    error: String
    startedAt: DateTime!
    completedAt: DateTime
    workflow: Workflow
  }

  type WorkflowError {
    title: String
    message: String
    code: String
    type: String
    details: JSON
  }

  type StepExecutionResponse {
    success: Boolean!
    result: JSON
    shouldProceed: Boolean!
    error: String
    structuredError: WorkflowError
  }

  type WorkflowCompletionResult {
    success: Boolean!
    result: JSON!
    executionId: ID!
    error: String
    structuredError: WorkflowError
  }

  type WorkflowsResult {
    workflows: [Workflow!]!
    total: Int!
  }

  type WorkflowStepsResult {
    steps: [WorkflowStep!]!
    total: Int!
  }

  type AppScreen {
    id: ID!
    name: String!
    context: MobileUserContext!
    icon: String!
    order: Int!
    isActive: Boolean!
    isTesting: Boolean!
    pages: [AppScreenPage!]!
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type AppScreenPage {
    id: ID!
    name: String!
    icon: String!
    order: Int!
    isActive: Boolean!
    isTesting: Boolean!
    screenId: String!
    screen: AppScreen!
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type AppScreenPageWorkflow {
    id: ID!
    pageId: String!
    workflowId: String!
    order: Int!
    isActive: Boolean!
    configOverride: JSON
    createdAt: DateTime!
    updatedAt: DateTime!
    page: AppScreenPage!
    workflow: Workflow!
  }

  type AppScreensResult {
    screens: [AppScreen!]!
    total: Int!
  }

  input CreateAppScreenInput {
    name: String!
    context: MobileUserContext!
    icon: String!
    order: Int
    isActive: Boolean
    isTesting: Boolean
  }

  input UpdateAppScreenInput {
    name: String
    icon: String
    order: Int
    isActive: Boolean
    isTesting: Boolean
  }

  input CreateAppScreenPageInput {
    name: String!
    icon: String!
    order: Int
    isActive: Boolean
    isTesting: Boolean
    screenId: String!
  }

  input UpdateAppScreenPageInput {
    name: String
    icon: String
    order: Int
    isActive: Boolean
    isTesting: Boolean
  }

  input CreateWorkflowInput {
    name: String!
    description: String
    isActive: Boolean
  }

  input UpdateWorkflowInput {
    name: String
    description: String
    isActive: Boolean
    linkedPageIds: [ID!]
  }

  input CreateWorkflowStepInput {
    workflowId: ID!
    type: WorkflowStepType!
    label: String!
    order: Int
    config: JSON!
    validation: JSON
    isActive: Boolean
    executionMode: StepExecutionMode
    triggerTiming: TriggerTiming
    triggerEndpoint: String
    triggerConfig: JSON
    timeoutMs: Int
    retryConfig: JSON
  }

  input UpdateWorkflowStepInput {
    type: WorkflowStepType
    label: String
    order: Int
    config: JSON
    validation: JSON
    isActive: Boolean
    executionMode: StepExecutionMode
    triggerTiming: TriggerTiming
    triggerEndpoint: String
    triggerConfig: JSON
    timeoutMs: Int
    retryConfig: JSON
  }

  input CreateWorkflowWithStepsInput {
    name: String!
    description: String
    isActive: Boolean
    steps: [StepInput!]!
  }

  input StepInput {
    type: WorkflowStepType!
    label: String!
    order: Int!
    config: JSON!
    validation: JSON
    isActive: Boolean
    executionMode: StepExecutionMode
    triggerTiming: TriggerTiming
  }

  input AttachWorkflowToPageInput {
    pageId: String!
    workflowId: String!
    order: Int
    isActive: Boolean
    configOverride: JSON
  }

  input UpdatePageWorkflowInput {
    order: Int
    isActive: Boolean
    configOverride: JSON
  }

  extend type Query {
    appScreens(context: MobileUserContext, page: Int, limit: Int): AppScreensResult! @auth(type: EITHER)
    appScreen(id: ID!): AppScreen @auth(type: EITHER)
    appScreenPages(screenId: ID!): [AppScreenPage!]! @auth(type: EITHER)
    
    workflows(page: Int, limit: Int, isActive: Boolean): WorkflowsResult! @auth(type: ADMIN)
    workflow(id: ID!): Workflow @auth(type: ADMIN)
    workflowSteps(workflowId: ID!, isActive: Boolean, page: Int = 1, limit: Int = 20): WorkflowStepsResult! @auth(type: ADMIN)
    workflowStep(id: ID!): WorkflowStep @auth(type: ADMIN)
    pageWorkflows(pageId: ID!): [AppScreenPageWorkflow!]! @auth(type: EITHER)

    workflowExecution(id: ID!): WorkflowExecution @auth(type: EITHER)
    userWorkflowExecutions(userId: ID!, status: WorkflowExecutionStatus, limit: Int): [WorkflowExecution!]! @auth(type: ADMIN)
  }

  extend type Mutation {
    createAppScreen(input: CreateAppScreenInput!): AppScreen! @auth(type: ADMIN)
    updateAppScreen(id: ID!, input: UpdateAppScreenInput!): AppScreen! @auth(type: ADMIN)
    deleteAppScreen(id: ID!): Boolean! @auth(type: ADMIN)
    reorderAppScreens(context: MobileUserContext!, screenIds: [ID!]!): [AppScreen!]! @auth(type: ADMIN)
    
    createAppScreenPage(input: CreateAppScreenPageInput!): AppScreenPage! @auth(type: ADMIN)
    updateAppScreenPage(id: ID!, input: UpdateAppScreenPageInput!): AppScreenPage! @auth(type: ADMIN)
    deleteAppScreenPage(id: ID!): Boolean! @auth(type: ADMIN)
    reorderAppScreenPages(screenId: ID!, pageIds: [ID!]!): [AppScreenPage!]! @auth(type: ADMIN)
    
    createWorkflow(input: CreateWorkflowInput!): Workflow! @auth(type: ADMIN)
    createWorkflowWithSteps(input: CreateWorkflowWithStepsInput!): Workflow! @auth(type: ADMIN)
    updateWorkflow(id: ID!, input: UpdateWorkflowInput!): Workflow! @auth(type: ADMIN)
    deleteWorkflow(id: ID!): Boolean! @auth(type: ADMIN)
    
    createWorkflowStep(input: CreateWorkflowStepInput!): WorkflowStep! @auth(type: ADMIN)
    updateWorkflowStep(id: ID!, input: UpdateWorkflowStepInput!): WorkflowStep! @auth(type: ADMIN)
    deleteWorkflowStep(id: ID!): Boolean! @auth(type: ADMIN)
    reorderWorkflowSteps(workflowId: ID!, stepIds: [ID!]!): [WorkflowStep!]! @auth(type: ADMIN)
    
    attachWorkflowToPage(input: AttachWorkflowToPageInput!): AppScreenPageWorkflow! @auth(type: ADMIN)
    detachWorkflowFromPage(id: ID!): Boolean! @auth(type: ADMIN)
    updatePageWorkflow(id: ID!, input: UpdatePageWorkflowInput!): AppScreenPageWorkflow! @auth(type: ADMIN)
    reorderPageWorkflows(pageId: ID!, workflowIds: [ID!]!): [AppScreenPageWorkflow!]! @auth(type: ADMIN)
    
    startWorkflowExecution(workflowId: ID!, pageId: ID!, initialContext: JSON): WorkflowExecution! @auth(type: MOBILE_USER)
    executeWorkflowStep(executionId: ID!, stepId: ID!, input: JSON, timing: TriggerTiming!): StepExecutionResponse! @auth(type: MOBILE_USER)
    completeWorkflowExecution(executionId: ID!): WorkflowCompletionResult! @auth(type: MOBILE_USER)
    cancelWorkflowExecution(executionId: ID!, reason: String): WorkflowExecution! @auth(type: EITHER)
  }
`;
