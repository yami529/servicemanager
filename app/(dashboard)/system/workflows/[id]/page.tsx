"use client";

import { gql, useQuery } from "@apollo/client";
import * as LucideIcons from "lucide-react";
import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { useApprovalMutation } from "@/hooks/use-approval-mutation";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";

const DynamicIcon = ({ name, className = "h-4 w-4" }: { name: string; className?: string }) => {
  const Icon = (LucideIcons as any)[name];
  if (!Icon) return <span className="text-xs">{name}</span>;
  return <Icon className={className} />;
};
import { VariableExplorer } from "@/components/workflows/variable-explorer";
import { extractPlaceholdersFromObject } from "@/lib/utils/placeholder-template";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { useI18n } from "@/components/providers/i18n-provider";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useRegionCurrency } from "@/hooks/use-region-currency";
import { toast } from "sonner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DataTable, DataTableColumn } from "@/components/data-table";
import { ArrowLeft, Calendar, Edit, Plus, Trash2, FileCheck } from "lucide-react";
import Link from "next/link";
import { useEntityApprovalLock } from "@/hooks/use-entity-approval-lock";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import { arrayMove, sortableKeyboardCoordinates } from "@dnd-kit/sortable";

const WORKFLOW_QUERY = gql`
  query Workflow($id: ID!) {
    workflow(id: $id) {
      id
      name
      description
      isActive
      version
      createdAt
      updatedAt
      steps {
        id
        type
        label
        order
        config
        validation
        isActive
        executionMode
        triggerTiming
        triggerEndpoint
        triggerConfig
        timeoutMs
        retryConfig
        createdAt
        updatedAt
        pendingApproval {
          id
          status
        }
      }
      screenPages {
        id
        page {
          id
          name
          icon
          screen {
            id
            name
            context
            icon
          }
        }
      }
    }
  }
`;

const FORMS_QUERY = gql`
  query Forms($isActive: Boolean) {
    forms(isActive: $isActive, limit: 1000) {
      forms {
        id
        name
        description
        category
        isActive
        schema
      }
      total
    }
  }
`;

const CORE_BANKING_ENDPOINTS_QUERY = gql`
  query CoreBankingEndpoints {
    coreBankingConnections {
      id
      name
      baseUrl
      isActive
      endpoints {
        id
        name
        method
        path
        bodyTemplate
        isActive
      }
    }
  }
`;

const AVAILABLE_BILLERS_QUERY = gql`
  query AvailableBillers {
    billers {
      id
      name
      slug
      displayName
      endpoints {
        id
        name
        endpointType
        method
        path
        bodyTemplate
        responseMapping
      }
    }
  }
`;

const CREATE_STEP = gql`
  mutation CreateWorkflowStep($input: CreateWorkflowStepInput!) {
    createWorkflowStep(input: $input) {
      id
      type
      label
      order
    }
  }
`;

const UPDATE_STEP = gql`
  mutation UpdateWorkflowStep($id: ID!, $input: UpdateWorkflowStepInput!) {
    updateWorkflowStep(id: $id, input: $input) {
      id
      type
      label
      order
    }
  }
`;

const DELETE_STEP = gql`
  mutation DeleteWorkflowStep($id: ID!) {
    deleteWorkflowStep(id: $id)
  }
`;

const REORDER_STEPS = gql`
  mutation ReorderWorkflowSteps($workflowId: ID!, $stepIds: [ID!]!) {
    reorderWorkflowSteps(workflowId: $workflowId, stepIds: $stepIds) {
      id
      order
    }
  }
`;

const UPDATE_WORKFLOW = gql`
  mutation UpdateWorkflow($id: ID!, $input: UpdateWorkflowInput!) {
    updateWorkflow(id: $id, input: $input) {
      id
      name
      description
      isActive
      screenPages {
        page {
          id
          name
        }
      }
    }
  }
`;

const APP_SCREENS_QUERY = gql`
  query AppScreens {
    appScreens {
      screens {
        id
        name
        icon
        pages {
          id
          name
          icon
        }
      }
      total
    }
  }
`;

import { SYSTEM_SERVICES, STEP_TYPES, TRANSACTION_TYPES } from "@/lib/constants/system-services";

export default function WorkflowDetailPage() {
  const { translate } = useI18n();
  const regionCurrency = useRegionCurrency();
  const params = useParams();
  const router = useRouter();
  const workflowId = params.id as string;

  const { isPending: isWorkflowLocked, request: approvalRequest } = useEntityApprovalLock("Workflow", workflowId);

  // Step dialog state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingStep, setEditingStep] = useState<any>(null);
  const [stepType, setStepType] = useState("");
  const [stepLabel, setStepLabel] = useState("");
  const [stepConfig, setStepConfig] = useState("{}");
  const [stepValidation, setStepValidation] = useState("");
  const [selectedFormId, setSelectedFormId] = useState("");

  // Execution configuration state
  const [executionMode, setExecutionMode] = useState("CLIENT_ONLY");
  const [triggerTiming, setTriggerTiming] = useState("");
  const [triggerEndpoint, setTriggerEndpoint] = useState("");
  const [triggerMethod, setTriggerMethod] = useState("POST");
  const [timeoutMs, setTimeoutMs] = useState("30000");

  const [maxRetries, setMaxRetries] = useState("0");

  // OTP specific state
  const [otpValidationEndpoint, setOtpValidationEndpoint] = useState("");

  // Confirmation step configuration
  const [confirmationMessage, setConfirmationMessage] = useState("");
  const [confirmButtonLabel, setConfirmButtonLabel] = useState("Confirm");
  const [declineButtonLabel, setDeclineButtonLabel] = useState("Cancel");
  const [declineAction, setDeclineAction] = useState("CANCEL");

  // Display step configuration
  const [displayMessage, setDisplayMessage] = useState("");

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<
    { id: string; label: string } | null
  >(null);

  // Core banking endpoint integration
  const [selectedEndpointId, setSelectedEndpointId] = useState("");
  const [parameterMapping, setParameterMapping] = useState<Record<string, string>>({});

  // Validation step state
  const [selectedServiceId, setSelectedServiceId] = useState<string>("");
  const [selectedMethodId, setSelectedMethodId] = useState<string>("");
  const [successMessage, setSuccessMessage] = useState<string>("");
  const [failureMessage, setFailureMessage] = useState<string>("");
  const [popEnabled, setPopEnabled] = useState<boolean>(false);
  const [popButtonName, setPopButtonName] = useState<string>("");
  const [selectedTransactionType, setSelectedTransactionType] = useState<string>("");
  const [selectedBillerType, setSelectedBillerType] = useState<string>("");
  const [selectedBillerEndpointId, setSelectedBillerEndpointId] = useState<string>("");

  // Workflow edit dialog state
  const [workflowDialogOpen, setWorkflowDialogOpen] = useState(false);
  const [workflowName, setWorkflowName] = useState("");
  const [workflowDescription, setWorkflowDescription] = useState("");
  const [workflowIsActive, setWorkflowIsActive] = useState(true);
  const [linkedPages, setLinkedPages] = useState<string[]>([]);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const { data, loading, error, refetch } = useQuery(WORKFLOW_QUERY, {
    variables: { id: workflowId },
  });

  const { data: screensData, loading: screensLoading } = useQuery(APP_SCREENS_QUERY);

  const { data: formsData, loading: formsLoading } = useQuery(FORMS_QUERY, {
    variables: { isActive: true },
  });

  const { data: endpointsData, loading: endpointsLoading } = useQuery(CORE_BANKING_ENDPOINTS_QUERY, {
    skip: stepType !== "API_CALL",
  });

  const { data: billersData, loading: billersLoading } = useQuery(AVAILABLE_BILLERS_QUERY);

  const [createStep, { loading: creating }] = useApprovalMutation(CREATE_STEP, {
    checkSuccess: (data) => !!data?.createWorkflowStep,
    successMessage: "common.messages.createdSuccessfully",
    onSuccess: () => { handleCloseDialog(); refetch(); },
    onApprovalRequired: () => { handleCloseDialog(); refetch(); },
  });

  const [updateStep, { loading: updating }] = useApprovalMutation(UPDATE_STEP, {
    checkSuccess: (data) => !!data?.updateWorkflowStep,
    successMessage: "common.messages.updatedSuccessfully",
    onSuccess: () => { handleCloseDialog(); refetch(); },
    onApprovalRequired: () => { handleCloseDialog(); refetch(); },
  });

  const [deleteStep] = useApprovalMutation(DELETE_STEP, {
    checkSuccess: (data) => data?.deleteWorkflowStep === true,
    successMessage: "common.messages.deletedSuccessfully",
    onSuccess: () => refetch(),
    onApprovalRequired: () => refetch(),
  });

  const [reorderSteps] = useApprovalMutation(REORDER_STEPS, {
    onApprovalRequired: () => refetch(),
    onEntityLocked: () => refetch(),
  });

  const [updateWorkflow, { loading: updatingWorkflow }] = useApprovalMutation(UPDATE_WORKFLOW, {
    checkSuccess: (data) => !!data?.updateWorkflow,
    successMessage: "common.messages.updatedSuccessfully",
    onSuccess: () => { setWorkflowDialogOpen(false); refetch(); },
    onApprovalRequired: () => { setWorkflowDialogOpen(false); refetch(); },
  });

  // Smart defaults based on step type
  useEffect(() => {
    if (!editingStep && stepType) {
      // Set smart defaults based on step type
      switch (stepType) {
        case "API_CALL":
          setExecutionMode("SERVER_SYNC");
          setTriggerTiming("AFTER_STEP");
          break;
        case "VALIDATION":
          setExecutionMode("SERVER_VALIDATION");
          setTriggerTiming("IMMEDIATE");
          break;
        case "POST_TRANSACTION":
        case "BILL_TRANSACTION":
          setExecutionMode("SERVER_ASYNC");
          setTriggerTiming("IMMEDIATE");
          break;
        case "FORM":
        case "CONFIRMATION":
        case "DISPLAY":
        case "REDIRECT":
          setExecutionMode("CLIENT_ONLY");
          setTriggerTiming("");
          break;

        case "OTP":
          setExecutionMode("SERVER_SYNC");
          setTriggerTiming("BOTH"); // OTP needs trigger (send) and validation (after)
          break;
        default:
          break;
      }
    }
  }, [stepType, editingStep]);

  const [linkPagesDialogOpen, setLinkPagesDialogOpen] = useState(false);

  const handleOpenWorkflowDialog = () => {
    const workflow = data?.workflow;
    if (workflow) {
      setWorkflowName(workflow.name);
      setWorkflowDescription(workflow.description || "");
      setWorkflowIsActive(workflow.isActive);
      setWorkflowDialogOpen(true);
    }
  };

  const handleOpenLinkPagesDialog = () => {
    const workflow = data?.workflow;
    if (workflow) {
      // Populate linked pages
      if (workflow.screenPages) {
        setLinkedPages(workflow.screenPages.map((sp: any) => sp.page.id));
      } else {
        setLinkedPages([]);
      }
      setLinkPagesDialogOpen(true);
    }
  };

  const handleUpdateWorkflow = async () => {
    if (!workflowName.trim()) {
      toast.error(translate("workflows.validation.pleaseEnterName"));
      return;
    }

    await updateWorkflow({
      variables: {
        id: workflowId,
        input: {
          name: workflowName,
          description: workflowDescription,
          isActive: workflowIsActive,
          // linkedPageIds removed from here
        },
      },
    });
  };

  const handleSaveLinkedPages = async () => {
    await updateWorkflow({
      variables: {
        id: workflowId,
        input: {
          linkedPageIds: linkedPages,
        },
      },
    });
    setLinkPagesDialogOpen(false);
  };

  const handleOpenDialog = (step?: any) => {
    if (step) {
      setEditingStep(step);
      setStepType(step.type);
      setStepLabel(step.label);
      setStepConfig(JSON.stringify(step.config, null, 2));
      setStepValidation(step.validation ? JSON.stringify(step.validation, null, 2) : "");

      // Extract formId if step type is FORM
      if (step.type === "FORM" && step.config?.formId) {
        setSelectedFormId(step.config.formId);
      }

      // Set execution configuration
      setExecutionMode(step.executionMode || "CLIENT_ONLY");
      setTriggerTiming(step.triggerTiming || "");
      setTriggerEndpoint(step.triggerEndpoint || "");
      setTriggerMethod(step.triggerConfig?.method || "POST");
      setTimeoutMs(step.timeoutMs?.toString() || "30000");
      setMaxRetries(step.retryConfig?.maxRetries?.toString() || "0");

      // Extract core banking endpoint and parameter mapping
      if (step.config?.endpointId) {
        setSelectedEndpointId(step.config.endpointId);
      }
      if (step.config?.parameterMapping) {
        setParameterMapping(step.config.parameterMapping);
      }

      // Set confirmation configuration
      if (step.type === "CONFIRMATION") {
        setConfirmationMessage(step.config?.message || "");
        setConfirmButtonLabel(step.config?.confirmLabel || "Confirm");
        setDeclineButtonLabel(step.config?.declineLabel || "Cancel");
        setDeclineAction(step.config?.declineAction || "CANCEL");
      }

      // Set display configuration
      if (step.type === "DISPLAY") {
        setDisplayMessage(step.config?.content || step.config?.text || "");
      }

      // Load OTP specific config
      if (step.type === "OTP") {
        setOtpValidationEndpoint(step.config?.validationEndpoint || "");
      }

      // Load Validation config
      if (step.type === "VALIDATION") {
        setSelectedServiceId(step.config?.serviceId || "");
        setSelectedMethodId(step.config?.methodId || "");
        setSuccessMessage(step.config?.successMessage || "");
        setFailureMessage(step.config?.failureMessage || "");
        setPopEnabled(step.config?.popEnabled || false);
        setPopButtonName(step.config?.popButtonName || "");
        
        // Load Biller-specific fields if service is billers
        if (step.config?.serviceId === "billers") {
          setSelectedBillerType(step.config?.billerType || step.config?.parameterMapping?.billerType || "");
          setSelectedBillerEndpointId(step.config?.endpointId || step.config?.parameterMapping?.endpointId || "");
        }

        if (step.config?.parameterMapping) {
          setParameterMapping(step.config.parameterMapping);
        }
      }

      // Load Post Transaction config
      if (step.type === "POST_TRANSACTION") {
        setSelectedTransactionType(step.config?.transactionType || "");
        if (step.config?.parameterMapping) {
          // Merge with defaults to ensure all fields are present
          const defaults: Record<string, string> = {
            amount: "",
            description: "",
            currency: regionCurrency ?? "",
          };

          // Add types specific defaults
          const type = step.config?.transactionType;
          if (["TRANSFER", "WALLET_TRANSFER", "FDH_BANK", "FDH_WALLET", "SELF"].includes(type)) {
            defaults["fromAccountNumber"] = "";
            defaults["toAccountNumber"] = "";
          } else if (type === "EXTERNAL_BANK" || type === "EXTERNAL_WALLET") {
            defaults["fromAccountNumber"] = "";
            defaults["toAccountNumber"] = "";
            defaults["bankCode"] = "";
          } else if (type === "DEBIT") {
            defaults["fromAccountNumber"] = "";
          } else if (type === "CREDIT") {
            defaults["toAccountNumber"] = "";
          }

          setParameterMapping({ ...defaults, ...step.config.parameterMapping });
        } else {
          // Fallback if no mapping exists but it's a POST_TRANSACTION
          setParameterMapping({
            amount: "",
            description: "",
            currency: regionCurrency ?? "",
          });
        }
        // Load messages if they exist for POST_TRANSACTION too
        setSuccessMessage(step.config?.successMessage || "");
        setFailureMessage(step.config?.failureMessage || "");
        setPopEnabled(step.config?.popEnabled || false);
        setPopButtonName(step.config?.popButtonName || "");
      }

      // Load Bill Transaction config
      if (step.type === "BILL_TRANSACTION") {
        setSelectedBillerType(step.config?.billerType || "");
        setSelectedBillerEndpointId(step.config?.endpointId || "");
        if (step.config?.parameterMapping) {
          setParameterMapping(step.config.parameterMapping);
        }
        // Load messages
        setSuccessMessage(step.config?.successMessage || "");
        setFailureMessage(step.config?.failureMessage || "");
      }
    } else {
      setEditingStep(null);
      setStepType("");
      setStepLabel("");
      setStepConfig("{}");
      setStepValidation("");
      setSelectedFormId("");

      // Reset execution configuration
      setExecutionMode("CLIENT_ONLY");
      setTriggerTiming("");
      setTriggerEndpoint("");
      setTriggerMethod("POST");
      setTimeoutMs("30000");
      setMaxRetries("0");

      // Reset core banking endpoint
      setSelectedEndpointId("");
      setParameterMapping({});

      // Reset Validation config
      setSelectedServiceId("");
      setSelectedMethodId("");
      setSuccessMessage("");
      setFailureMessage("");
      setPopEnabled(false);
      setPopButtonName("");
      setPopEnabled(false);
      setPopButtonName("");
      setSelectedTransactionType("");
      setSelectedBillerType("");
      setSelectedBillerEndpointId("");
    }
    setDialogOpen(true);
  };

  const handleCloseDialog = () => {
    setDialogOpen(false);
    setEditingStep(null);
    setStepType("");
    setStepLabel("");
    setStepConfig("{}");
    setStepValidation("");
    setSelectedFormId("");

    // Reset Validation config
    setSelectedServiceId("");
    setSelectedMethodId("");
    setSuccessMessage("");
    setFailureMessage("");
    setPopEnabled(false);
    setPopButtonName("");
    setPopEnabled(false);
    setPopButtonName("");
    setSelectedTransactionType("");
    setSelectedBillerType("");
    setSelectedBillerEndpointId("");

    // Reset confirmation configuration
    setConfirmationMessage("");
    setConfirmButtonLabel("Confirm");
    setDeclineButtonLabel("Cancel");
    setConfirmButtonLabel("Confirm");
    setDeclineButtonLabel("Cancel");
    setDeclineAction("CANCEL");

    // Reset display configuration
    setDisplayMessage("");

    // Reset OTP specific state
    setOtpValidationEndpoint("");

    // Reset execution configuration
    setExecutionMode("CLIENT_ONLY");
    setTriggerTiming("");
    setTriggerEndpoint("");
    setTriggerMethod("POST");
    setTimeoutMs("30000");
    setMaxRetries("0");

    // Reset core banking endpoint
    setSelectedEndpointId("");
    setParameterMapping({});
  };

  const handleSubmit = async () => {
    if (!stepType || !stepLabel) {
      toast.error(translate("workflows.validation.pleaseFillRequired"));
      return;
    }

    // Validate form selection for FORM type
    if (stepType === "FORM" && !selectedFormId) {
      toast.error(translate("workflows.validation.pleaseSelectForm"));
      return;
    }

    // Validate message for DISPLAY type
    if (stepType === "DISPLAY" && !displayMessage.trim()) {
      toast.error(translate("workflows.validation.pleaseEnterDisplayMessage"));
      return;
    }

    // Validate endpoint selection for API_CALL type
    if (stepType === "API_CALL" && executionMode !== "CLIENT_ONLY") {
      if (!selectedEndpointId) {
        toast.error(translate("workflows.validation.pleaseSelectCoreBankingEndpoint"));
        return;
      }
    }

    // Validate execution configuration
    if (executionMode !== "CLIENT_ONLY" && stepType !== "OTP") {
      if (!triggerTiming) {
        toast.error(translate("workflows.validation.pleaseSelectTriggerTiming"));
        return;
      }
      // VALIDATION and POST_TRANSACTION types don't need an explicit trigger endpoint
      if (!triggerEndpoint && stepType !== "API_CALL" && stepType !== "VALIDATION" && stepType !== "POST_TRANSACTION" && stepType !== "BILL_TRANSACTION") {
        toast.error(translate("workflows.validation.pleaseEnterTriggerEndpoint"));
        return;
      }
    }

    // Validate OTP configuration
    if (stepType === "OTP") {
      // Configuration is simplified, no specific validation needed
    }

    // Validate Validation and Post Transaction configuration
    if (stepType === "VALIDATION") {
      if (!selectedServiceId) {
        toast.error(translate("workflows.validation.pleaseSelectService"));
        return;
      }
      if (!selectedMethodId) {
        toast.error(translate("workflows.validation.pleaseSelectValidationMethod"));
        return;
      }
    }

    if (stepType === "POST_TRANSACTION") {
      if (!selectedTransactionType) {
        toast.error(translate("workflows.validation.pleaseSelectTransactionType"));
        return;
      }
    }

    if (stepType === "BILL_TRANSACTION") {
      if (!selectedBillerType) {
        toast.error(translate("workflows.validation.pleaseSelectBillerType"));
        return;
      }
      if (!selectedBillerEndpointId) {
        toast.error(translate("workflows.validation.pleaseSelectBillerApiEndpoint"));
        return;
      }
    }

    let parsedConfig;
    let parsedValidation = null;

    try {
      parsedConfig = JSON.parse(stepConfig);
    } catch (e) {
      toast.error(translate("workflows.validation.invalidJsonConfig"));
      return;
    }

    // Merge formId into config for FORM type
    if (stepType === "FORM") {
      parsedConfig = { ...parsedConfig, formId: selectedFormId };
    }

    // Merge endpoint and parameter mapping into config for API_CALL type
    if (stepType === "API_CALL" && selectedEndpointId) {
      const selectedEndpoint = endpointsData?.coreBankingConnections
        ?.flatMap((conn: any) => conn.endpoints)
        ?.find((endpoint: any) => endpoint.id === selectedEndpointId);

      if (selectedEndpoint) {
        parsedConfig = {
          ...parsedConfig,
          endpointId: selectedEndpointId,
          endpointName: selectedEndpoint.name,
          parameterMapping,
        };

        // Auto-set trigger endpoint from the selected core banking endpoint
        if (!triggerEndpoint) {
          setTriggerEndpoint(selectedEndpoint.path);
        }
      }
    }

    // Merge confirmation config
    if (stepType === "CONFIRMATION") {
      parsedConfig = {
        ...parsedConfig,
        message: confirmationMessage,
        confirmLabel: confirmButtonLabel,
        declineLabel: declineButtonLabel,
        declineAction: declineAction,
      };
    }

    // Merge display config
    if (stepType === "DISPLAY") {
      parsedConfig = {
        ...parsedConfig,
        content: displayMessage,
      };
    }

    // Merge OTP config
    if (stepType === "OTP") {
      parsedConfig = {
        ...parsedConfig,
        validationEndpoint: otpValidationEndpoint,
      };
    }

    // Merge config for POST_TRANSACTION
    if (stepType === "POST_TRANSACTION") {
      parsedConfig = {
        ...parsedConfig,
        transactionType: selectedTransactionType,
        parameterMapping,
        successMessage,
        failureMessage,
        popEnabled,
        popButtonName,
      };
    }

    // Merge Validation config
    if (stepType === "VALIDATION") {
      parsedConfig = {
        ...parsedConfig,
        serviceId: selectedServiceId,
        methodId: selectedMethodId,
        parameterMapping,
        successMessage,
        failureMessage,
        popEnabled,
        popButtonName: popEnabled ? popButtonName : undefined,
      };

      // Add Biller-specific fields if service is billers
      if (selectedServiceId === "billers") {
        parsedConfig.billerType = selectedBillerType;
        parsedConfig.endpointId = selectedBillerEndpointId;
      }
    }

    if (stepValidation.trim()) {
      try {
        parsedValidation = JSON.parse(stepValidation);
      } catch (e) {
        toast.error(translate("workflows.validation.invalidJsonValidation"));
        return;
      }
    }

    // Prepare trigger config
    const triggerConfig = triggerEndpoint ? {
      method: triggerMethod,
    } : null;

    // Prepare retry config
    const retryConfig = maxRetries !== "0" ? {
      maxRetries: parseInt(maxRetries),
      initialDelayMs: 1000,
    } : null;

    // Merge config for POST_TRANSACTION
    if (stepType === "POST_TRANSACTION") {
      parsedConfig = {
        ...parsedConfig,
        transactionType: selectedTransactionType,
        parameterMapping,
        successMessage,
        failureMessage,
        popEnabled,
        popButtonName
      };
    }

    // Merge config for BILL_TRANSACTION
    if (stepType === "BILL_TRANSACTION") {
      parsedConfig = {
        ...parsedConfig,
        billerType: selectedBillerType,
        endpointId: selectedBillerEndpointId,
        parameterMapping,
        successMessage,
        failureMessage,
        popEnabled,
        popButtonName: popEnabled ? popButtonName : undefined,
      };
    }

    if (editingStep) {
      await updateStep({
        variables: {
          id: editingStep.id,
          input: {
            type: stepType,
            label: stepLabel,
            config: parsedConfig,
            validation: parsedValidation,
            executionMode,
            triggerTiming: triggerTiming || null,
            triggerEndpoint: triggerEndpoint || null,
            triggerConfig,
            timeoutMs: parseInt(timeoutMs),
            retryConfig,
          },
        },
      });
    } else {
      const steps = data?.workflow?.steps || [];
      const maxOrder = steps.reduce((max: number, s: any) => Math.max(max, s.order ?? 0), 0);
      await createStep({
        variables: {
          input: {
            workflowId,
            type: stepType,
            label: stepLabel,
            order: maxOrder + 1,
            config: parsedConfig,
            validation: parsedValidation,
            isActive: true,
            executionMode,
            triggerTiming: triggerTiming || null,
            triggerEndpoint: triggerEndpoint || null,
            triggerConfig,
            timeoutMs: parseInt(timeoutMs),
            retryConfig,
          },
        },
      });
    }
  };

  const handleDelete = (id: string, label: string) => {
    setDeleteTarget({ id, label });
    setDeleteDialogOpen(true);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    await deleteStep({ variables: { id: deleteTarget.id } });
    setDeleteDialogOpen(false);
    setDeleteTarget(null);
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;

    if (!over || active.id === over.id) {
      return;
    }

    const steps = data?.workflow?.steps || [];
    const oldIndex = steps.findIndex((s: any) => s.id === active.id);
    const newIndex = steps.findIndex((s: any) => s.id === over.id);

    const reordered = arrayMove(steps, oldIndex, newIndex);

    await reorderSteps({
      variables: {
        workflowId,
        stepIds: reordered.map((s: any) => s.id),
      },
    });

    refetch();
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background px-4 py-6">
        <div className="text-center py-8 text-muted-foreground">Loading...</div>
      </div>
    );
  }

  if (error || !data?.workflow) {
    return (
      <div className="min-h-screen bg-background px-4 py-6">
        <div className="text-center py-8 text-destructive">
          Workflow not found or error loading data
        </div>
      </div>
    );
  }

  const workflow = data.workflow;
  const steps = workflow.steps || [];

  const stepColumns: DataTableColumn<any>[] = [
    {
      id: "type",
      header: translate("common.table.columns.type"),
      accessor: (step: any) => <Badge variant="outline">{step.type}</Badge>,
    },
    {
      id: "label",
      header: translate("common.table.columns.label"),
      accessor: (step: any) => {
        const isStepLocked = !!step.pendingApproval;
        return (
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <p className="font-medium">{step.label}</p>
              {isStepLocked && (
                <Badge variant="secondary" className="text-xs">
                  <LucideIcons.Lock className="h-3 w-3 mr-1" />
                  {translate("workflows.locked.stepBadge")}
                </Badge>
              )}
            </div>
            {step.executionMode !== "CLIENT_ONLY" && (
              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                <span className="inline-flex items-center">
                  {step.executionMode === "SERVER_SYNC" && <LucideIcons.RefreshCw className="h-3 w-3" />}
                  {step.executionMode === "SERVER_ASYNC" && <LucideIcons.Rocket className="h-3 w-3" />}
                  {step.executionMode === "SERVER_VALIDATION" && <LucideIcons.CheckCircle2 className="h-3 w-3" />}
                  <span className="ml-1">
                    {step.executionMode === "SERVER_SYNC" && "Sync"}
                    {step.executionMode === "SERVER_ASYNC" && "Async"}
                    {step.executionMode === "SERVER_VALIDATION" && "Validation"}
                  </span>
                </span>
                {step.triggerTiming && (
                  <span className="text-muted-foreground">
                    • {step.triggerTiming === "BEFORE_STEP" && "Before"}
                    {step.triggerTiming === "AFTER_STEP" && "After"}
                    {step.triggerTiming === "BOTH" && "Before & After"}
                  </span>
                )}
              </div>
            )}
          </div>
        );
      },
    },
    {
      id: "status",
      header: translate("common.table.columns.status"),
      accessor: (step: any) => (
        <Badge variant={step.isActive ? "default" : "secondary"}>
          {step.isActive ? "Active" : "Inactive"}
        </Badge>
      ),
    },
    {
      id: "actions",
      header: translate("common.table.columns.actions"),
      accessor: (step: any) => {
        const isStepLocked = !!step.pendingApproval;
        return (
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isWorkflowLocked || isStepLocked}
              onClick={() => handleOpenDialog(step)}
            >
              <Edit className="h-4 w-4 mr-2" />
              {translate("common.actions.edit")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isWorkflowLocked || isStepLocked}
              className="text-destructive hover:text-destructive hover:bg-destructive/10"
              onClick={() => handleDelete(step.id, step.label)}
            >
              <Trash2 className="h-4 w-4 mr-2" />
              {translate("common.actions.delete")}
            </Button>
          </div>
        );
      },
    },
  ];

  // Calculate previous steps for VariableExplorer
  const availableSteps = editingStep
    ? steps.filter((s: any) => s.order < editingStep.order)
    : steps; // If adding new step, all existing steps are previous

  return (
    <div className="min-h-screen bg-background px-4 py-6">
      <div className="mb-6 flex items-center justify-between">
        <Link href="/system/workflows">
          <Button variant="outline" size="sm" className="text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4 mr-2" />
            {`${translate("common.actions.backTo")} ${translate("common.entities.workflows")}`}
          </Button>
        </Link>
        <Button onClick={handleOpenWorkflowDialog} disabled={isWorkflowLocked}>
          <Edit className="h-4 w-4 mr-2" />
          {`${translate("common.actions.edit")} ${translate("common.entities.workflow")}`}
        </Button>
      </div>

      {isWorkflowLocked && (
        <div className="mb-6 p-4 rounded-lg border bg-muted/50 flex items-center gap-3">
          <FileCheck className="h-5 w-5 text-primary" />
          <div>
            <p className="text-sm font-medium">
              {translate("workflows.locked.workflowBanner")}
            </p>
            <p className="text-xs text-muted-foreground">
              {translate("workflows.locked.level")} {approvalRequest?.currentLevel}/{approvalRequest?.requiredLevels} — {translate("workflows.locked.requestedBy")}{" "}
              {approvalRequest?.requestedBy?.name || approvalRequest?.requestedBy?.email}
            </p>
          </div>
        </div>
      )}

      {/* Workflow Info Card */}
      <Card className="mb-6">
        <CardHeader>
          <div className="flex items-start justify-between">
            <div>
              <CardTitle className="text-2xl">{workflow.name}</CardTitle>
              <p className="text-muted-foreground mt-2">
                {workflow.description || "No description"}
              </p>
              <div className="flex items-center gap-2 mt-3">
                <Badge variant={workflow.isActive ? "default" : "secondary"}>
                  {workflow.isActive ? "Active" : "Inactive"}
                </Badge>
                <Badge variant="outline">Version {workflow.version}</Badge>
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <span className="text-muted-foreground">Steps:</span>{" "}
              {steps.length}
            </div>
            <div>
              <span className="text-muted-foreground">Attached to:</span>{" "}
              {workflow.screenPages.length} pages
            </div>
            <div>
              <span className="text-muted-foreground">Created:</span>{" "}
              <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                <Calendar size={16} />
                {new Date(workflow.createdAt).toLocaleString(undefined, {
                  year: "numeric",
                  month: "short",
                  day: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                })}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground">Updated:</span>{" "}
              <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                <Calendar size={16} />
                {new Date(workflow.updatedAt).toLocaleString(undefined, {
                  year: "numeric",
                  month: "short",
                  day: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                })}
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Workflow Steps Card */}
      <Card className="mb-6">
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Workflow Steps</CardTitle>
            <p className="text-sm text-muted-foreground mt-1">
              Define the sequence of actions for this workflow
            </p>
          </div>
          <Button onClick={() => handleOpenDialog()} size="sm" disabled={isWorkflowLocked}>
            <Plus className="h-4 w-4 mr-2" />
            {`${translate("common.actions.add")} ${translate("common.entities.step")}`}
          </Button>
        </CardHeader>
        <CardContent>
          {steps.length === 0 ? (
            <div className="text-center py-12">
              <div className="text-4xl mb-4">📋</div>
              <div className="text-muted-foreground mb-4">
                No steps defined yet
              </div>
              <Button onClick={() => handleOpenDialog()} disabled={isWorkflowLocked}>
                <Plus className="h-4 w-4 mr-2" />
                {`${translate("common.actions.addFirst")} ${translate("common.entities.step")}`}
              </Button>
            </div>
          ) : (
            <div className="border rounded-lg">
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleDragEnd}
              >
                <DataTable
                  data={steps}
                  columns={stepColumns}
                  showRowNumbers
                  hideSearch
                  pageSize={steps.length || 10}
                  sortable={{
                    ids: steps.map((s: any) => s.id),
                    onDragEnd: handleDragEnd,
                    rowId: (row) => row.id,
                  }}
                />
              </DndContext>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Attached Pages Card */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Attached to Pages</CardTitle>
            <p className="text-sm text-muted-foreground mt-1">
              Pages currently using this workflow
            </p>
          </div>
          <Button variant="outline" size="sm" className="text-primary" onClick={handleOpenLinkPagesDialog}>
            <Plus className="h-4 w-4 mr-2" />
            Manage Pages
          </Button>
        </CardHeader>
        <CardContent>
          {workflow.screenPages.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              Not attached to any pages yet
            </div>
          ) : (
            <div className="space-y-2">
              {workflow.screenPages.map((sp: any) => (
                <Link
                  key={sp.id}
                  href={`/system/app-screens/${sp.page.screen.id}/pages/${sp.page.id}`}
                >
                  <div className="flex items-center gap-3 p-3 border rounded-lg hover:bg-muted/50 transition-colors">
                    <span className="text-2xl">
                      <DynamicIcon name={sp.page.screen.icon} className="h-6 w-6" />
                    </span>
                    <div className="flex-1">
                      <div className="flex items-center gap-1 font-medium">
                        {sp.page.screen.name}
                        <span className="text-muted-foreground">/</span>
                        <DynamicIcon name={sp.page.icon} className="h-4 w-4" />
                        {sp.page.name}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {sp.page.screen.context}
                      </p>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Edit Workflow Dialog */}
      <Dialog open={workflowDialogOpen} onOpenChange={setWorkflowDialogOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Edit Workflow</DialogTitle>
            <DialogDescription>
              Update workflow details below
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            {/* Workflow Name */}
            <div className="space-y-2">
              <Label htmlFor="workflow-name">Workflow Name *</Label>
              <Input
                id="workflow-name"
                placeholder="e.g., Money Transfer Workflow"
                value={workflowName}
                onChange={(e) => setWorkflowName(e.target.value)}
              />
            </div>

            {/* Description */}
            <div className="space-y-2">
              <Label htmlFor="workflow-description">Description</Label>
              <Textarea
                id="workflow-description"
                placeholder="Describe what this workflow does..."
                value={workflowDescription}
                onChange={(e) => setWorkflowDescription(e.target.value)}
                rows={4}
              />
            </div>

            {/* Active Status */}
            <div className="flex items-center space-x-2">
              <Switch
                id="workflow-active"
                checked={workflowIsActive}
                onCheckedChange={setWorkflowIsActive}
              />
              <Label htmlFor="workflow-active">Active</Label>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setWorkflowDialogOpen(false)}
              disabled={updatingWorkflow}
            >
              {translate("common.actions.cancel")}
            </Button>
            <Button
              onClick={handleUpdateWorkflow}
              disabled={updatingWorkflow || !workflowName.trim()}
            >
              {updatingWorkflow
                ? translate("common.state.updating")
                : `${translate("common.actions.update")} ${translate("common.entities.workflow")}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Link Pages Dialog */}
      <Dialog open={linkPagesDialogOpen} onOpenChange={setLinkPagesDialogOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Link Pages</DialogTitle>
            <DialogDescription>
              Select the mobile app pages where this workflow should be triggered.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="border rounded-md p-3 max-h-[400px] overflow-y-auto space-y-4">
              {screensLoading ? (
                <p className="text-xs text-muted-foreground">Loading screens...</p>
              ) : (
                screensData?.appScreens?.screens?.map((screen: any) => (
                  <div key={screen.id} className="space-y-2">
                    <div className="flex items-center gap-2 sticky top-0 bg-background/95 backdrop-blur py-1 z-10 border-b">
                      <DynamicIcon name={screen.icon} className="h-4 w-4 text-muted-foreground" />
                      <span className="text-sm font-semibold text-muted-foreground">
                        {screen.name}
                      </span>
                    </div>
                    <div className="pl-4 grid grid-cols-1 gap-2">
                      {screen.pages?.map((page: any) => (
                        <div key={page.id} className="flex items-center space-x-2">
                          <Checkbox
                            id={`page-${page.id}`}
                            checked={linkedPages.includes(page.id)}
                            onCheckedChange={(checked) => {
                              if (checked) {
                                setLinkedPages([...linkedPages, page.id]);
                              } else {
                                setLinkedPages(linkedPages.filter((id) => id !== page.id));
                              }
                            }}
                          />
                          <Label htmlFor={`page-${page.id}`} className="flex items-center gap-2 text-sm font-normal cursor-pointer select-none">
                            <DynamicIcon name={page.icon} className="h-4 w-4" />
                            {page.name}
                          </Label>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setLinkPagesDialogOpen(false)}
              disabled={updatingWorkflow}
            >
              {translate("common.actions.cancel")}
            </Button>
            <Button
              onClick={handleSaveLinkedPages}
              disabled={updatingWorkflow}
            >
              {updatingWorkflow ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add/Edit Step Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-[90vw] w-[90vw] sm:max-w-[90vw] max-h-[90vh] h-[90vh] overflow-hidden flex flex-col p-0">
          <DialogHeader className="p-6 pb-2">
            <DialogTitle>
              {editingStep ? "Edit Step" : "Add New Step"}
            </DialogTitle>
            <DialogDescription>
              {editingStep
                ? "Update the step details below"
                : "Configure a new step for this workflow"}
            </DialogDescription>
          </DialogHeader>


          <div className="flex-1 overflow-hidden flex gap-4 p-6 pt-2">

            {/* Left Column: Variable Explorer (if available) */}
            {availableSteps.length > 0 && (
              <div className="w-1/3 min-w-[300px] border-r pr-4 overflow-y-auto">
                <VariableExplorer
                  previousSteps={availableSteps}
                  forms={formsData?.forms?.forms || []}
                  billers={billersData?.billers || []}
                />
              </div>
            )}

            {/* Right Column: Step Configuration Form */}
            <div className="flex-1 overflow-y-auto pr-2">
              <div className="space-y-4">
                {/* Step Type */}
                <div className="space-y-2">
                  <Label htmlFor="type">Step Type *</Label>
                  <Select value={stepType} onValueChange={setStepType}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select step type" />
                    </SelectTrigger>
                    <SelectContent>
                      {STEP_TYPES.map((type) => (
                        <SelectItem key={type.value} value={type.value}>
                          <div>
                            <p className="font-medium">{type.label}</p>
                            <p className="text-xs text-muted-foreground">
                              {type.description}
                            </p>
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Form Selector - Only show when step type is FORM */}
                {stepType === "FORM" && (
                  <div className="space-y-2">
                    <Label htmlFor="form">Select Form *</Label>
                    <Select value={selectedFormId} onValueChange={setSelectedFormId}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select a form" />
                      </SelectTrigger>
                      <SelectContent>
                        {formsLoading ? (
                          <div className="p-2 text-sm text-muted-foreground">Loading forms...</div>
                        ) : formsData?.forms?.forms?.length === 0 ? (
                          <div className="p-2 text-sm text-muted-foreground">No forms available</div>
                        ) : (
                          formsData?.forms?.forms?.map((form: any) => (
                            <SelectItem key={form.id} value={form.id}>
                              <div>
                                <p className="font-medium">{form.name}</p>
                                {form.description && (
                                  <p className="text-xs text-muted-foreground">
                                    {form.description}
                                  </p>
                                )}
                                {form.category && (
                                  <Badge variant="outline" className="text-xs mt-1">
                                    {form.category}
                                  </Badge>
                                )}
                              </div>
                            </SelectItem>
                          ))
                        )}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      The form that will be displayed to the user
                    </p>
                  </div>
                )}

                {/* Confirmation Configuration - Only show when step type is CONFIRMATION */}
                {stepType === "CONFIRMATION" && (
                  <div className="space-y-4 border rounded-md p-4 bg-muted/50 border-border">
                    <div className="space-y-2">
                      <Label htmlFor="confirmationMessage">Confirmation Message Template *</Label>
                      <Textarea
                        id="confirmationMessage"
                        placeholder="e.g. Do you want to pay {{ step_0_result.amount }} to {{ step_0_result.recipient }}?"
                        value={confirmationMessage}
                        onChange={(e) => setConfirmationMessage(e.target.value)}
                        rows={4}
                      />
                      <p className="text-xs text-muted-foreground">
                        Use <code className="bg-muted px-1 rounded">{"{{ variable_name }}"}</code> as placeholders.
                        Available variables: <code className="bg-muted px-1 rounded">step_N_result.field</code>
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="confirmLabel">Confirm Button Label</Label>
                        <Input
                          id="confirmLabel"
                          placeholder="e.g. Proceed"
                          value={confirmButtonLabel}
                          onChange={(e) => setConfirmButtonLabel(e.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="declineLabel">Decline Button Label</Label>
                        <Input
                          id="declineLabel"
                          placeholder="e.g. Cancel"
                          value={declineButtonLabel}
                          onChange={(e) => setDeclineButtonLabel(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="declineAction">Decline Action</Label>
                      <Select value={declineAction} onValueChange={setDeclineAction}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="CANCEL">Cancel Workflow</SelectItem>
                          <SelectItem value="PREVIOUS_STEP">Go to Previous Step</SelectItem>
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">
                        Action to take when the user declines the confirmation
                      </p>
                    </div>
                  </div>
                )}

                {/* Display Configuration - Only show when step type is DISPLAY */}
                {stepType === "DISPLAY" && (
                  <div className="space-y-4 border rounded-md p-4 bg-muted/50 border-border">
                    <div className="space-y-2">
                      <Label htmlFor="displayMessage">Display Message *</Label>
                      <Textarea
                        id="displayMessage"
                        placeholder="e.g. Your payment of {{ step_0_result.amount }} to {{ step_0_result.recipient }} is complete."
                        value={displayMessage}
                        onChange={(e) => setDisplayMessage(e.target.value)}
                        rows={4}
                      />
                      <p className="text-xs text-muted-foreground">
                        Use <code className="bg-muted px-1 rounded">{"{{ variable_name }}"}</code> as placeholders.
                        Available variables: <code className="bg-muted px-1 rounded">step_N_result.field</code>
                      </p>
                    </div>
                  </div>
                )}

                {/* Bill Transaction Configuration */}
                {stepType === "BILL_TRANSACTION" && (
                  <div className="space-y-4 border rounded-md p-4 bg-muted/50">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="billerType">Biller *</Label>
                        <Select value={selectedBillerType} onValueChange={(value) => {
                          setSelectedBillerType(value);
                          setSelectedBillerEndpointId(""); // Reset endpoint when biller changes
                        }}>
                          <SelectTrigger>
                            <SelectValue placeholder={billersLoading ? "Loading..." : "Select biller"} />
                          </SelectTrigger>
                          <SelectContent>
                            {billersData?.billers?.map((biller: any) => (
                              <SelectItem key={biller.slug} value={biller.slug}>
                                {biller.displayName || biller.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="billerEndpoint">API Endpoint *</Label>
                        <Select 
                          value={selectedBillerEndpointId} 
                          onValueChange={setSelectedBillerEndpointId}
                          disabled={!selectedBillerType}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select endpoint" />
                          </SelectTrigger>
                          <SelectContent>
                            {billersData?.billers
                              ?.find((b: any) => b.slug === selectedBillerType)
                              ?.endpoints?.map((ep: any) => (
                                <SelectItem key={ep.id} value={ep.id}>
                                  {ep.name} ({ep.endpointType})
                                </SelectItem>
                              ))
                            }
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {selectedBillerEndpointId && (() => {
                      const billerEndpoint = billersData?.billers
                        ?.find((b: any) => b.slug === selectedBillerType)
                        ?.endpoints?.find((ep: any) => ep.id === selectedBillerEndpointId);

                      // Placeholders can live in the path (GET-style calls) as
                      // well as the body template (POST-style calls).
                      const inputParams = extractPlaceholdersFromObject({
                        path: billerEndpoint?.path,
                        bodyTemplate: billerEndpoint?.bodyTemplate,
                      });

                      // Extract output keys from responseMapping, excluding the
                      // reserved __successPath/__successValues/__errorMessagePath
                      // config keys, which aren't real response data fields.
                      const outputFields = billerEndpoint?.responseMapping
                        ? Object.keys(billerEndpoint.responseMapping).filter((key) => !key.startsWith("__"))
                        : [];

                      return (
                        <div className="space-y-3">
                          {inputParams.length > 0 && (
                            <div className="space-y-2 border rounded-md p-3 bg-card">
                              <Label className="text-xs font-semibold uppercase text-muted-foreground">Request Parameters</Label>
                              <div className="grid gap-2">
                                {inputParams.map((param: string) => (
                                  <div key={param} className="grid grid-cols-3 gap-2 items-center">
                                    <Label className="text-xs font-mono">{param}</Label>
                                    <Input
                                      placeholder="Value or {{variable}}"
                                      className="col-span-2 h-8 text-sm"
                                      value={parameterMapping[param] || ""}
                                      onChange={(e) => setParameterMapping({ ...parameterMapping, [param]: e.target.value })}
                                    />
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {outputFields.length > 0 && (
                            <div className="rounded-md border p-3 bg-muted/30">
                              <Label className="text-xs font-semibold uppercase text-muted-foreground">Available Response Fields</Label>
                              <p className="text-xs text-muted-foreground mt-1 mb-2">
                                Reference these in later steps as <code className="bg-muted px-1 rounded">{"{{step_N_result.field}}"}</code>
                              </p>
                              <div className="flex flex-wrap gap-1">
                                {outputFields.map((field: string) => (
                                  <code key={field} className="text-xs bg-muted px-1.5 py-0.5 rounded border">{field}</code>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    <div className="space-y-2">
                      <Label htmlFor="successMessage">Success Message</Label>
                      <Input
                        id="successMessage"
                        placeholder="Payment successful"
                        value={successMessage}
                        onChange={(e) => setSuccessMessage(e.target.value)}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="failureMessage">Failure Message</Label>
                      <Input
                        id="failureMessage"
                        placeholder="Payment failed"
                        value={failureMessage}
                        onChange={(e) => setFailureMessage(e.target.value)}
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <Checkbox
                        id="popEnabled"
                        checked={popEnabled}
                        onCheckedChange={(checked) => setPopEnabled(checked === true)}
                      />
                      <Label htmlFor="popEnabled" className="cursor-pointer">Enable Proof of Payment (POP)</Label>
                    </div>

                    {popEnabled && (
                      <div className="space-y-2">
                        <Label htmlFor="popButtonName">POP Button Name</Label>
                        <Input
                          id="popButtonName"
                          placeholder="View Receipt"
                          value={popButtonName}
                          onChange={(e) => setPopButtonName(e.target.value)}
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* Core Banking Endpoint Selector - Only show when step type is API_CALL */}
                {stepType === "API_CALL" && executionMode !== "CLIENT_ONLY" && (
                  <div className="space-y-2">
                    <Label htmlFor="endpoint">Select Core Banking Endpoint *</Label>
                    <Select value={selectedEndpointId} onValueChange={(value) => {
                      setSelectedEndpointId(value);
                      // Auto-populate trigger endpoint and method
                      const selectedEndpoint = endpointsData?.coreBankingConnections
                        ?.flatMap((conn: any) => conn.endpoints)
                        ?.find((endpoint: any) => endpoint.id === value);
                      if (selectedEndpoint) {
                        setTriggerEndpoint(selectedEndpoint.path);
                        setTriggerMethod(selectedEndpoint.method);
                      }
                    }}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select an endpoint" />
                      </SelectTrigger>
                      <SelectContent>
                        {endpointsLoading ? (
                          <div className="p-2 text-sm text-muted-foreground">Loading endpoints...</div>
                        ) : !endpointsData?.coreBankingConnections?.length ? (
                          <div className="p-2 text-sm text-muted-foreground">No endpoints available</div>
                        ) : (
                          endpointsData.coreBankingConnections.map((connection: any) => (
                            connection.endpoints?.length > 0 && (
                              <div key={connection.id}>
                                <div className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">
                                  {connection.name}
                                </div>
                                {connection.endpoints.map((endpoint: any) => (
                                  <SelectItem key={endpoint.id} value={endpoint.id}>
                                    <div>
                                      <p className="font-medium">{endpoint.name}</p>
                                      <p className="text-xs text-muted-foreground">
                                        {endpoint.method} {endpoint.path}
                                      </p>
                                    </div>
                                  </SelectItem>
                                ))}
                              </div>
                            )
                          ))
                        )}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      Select the core banking API endpoint to call
                    </p>
                  </div>
                )}

                {/* Parameter Mapping - Show when endpoint is selected */}
                {stepType === "API_CALL" && selectedEndpointId && (
                  <div className="space-y-2">
                    <Label>Parameter Mapping</Label>
                    <div className="border rounded-md p-3 space-y-2 bg-muted/50">
                      <p className="text-xs text-muted-foreground mb-2">
                        Map endpoint parameters to data collected in previous steps.
                        Use dot notation for nested fields (e.g., "step_0.amount").
                      </p>
                      {(() => {
                        const selectedEndpoint = endpointsData?.coreBankingConnections
                          ?.flatMap((conn: any) => conn.endpoints)
                          ?.find((endpoint: any) => endpoint.id === selectedEndpointId);

                        if (!selectedEndpoint?.bodyTemplate) {
                          return (
                            <p className="text-xs text-muted-foreground">
                              No parameters defined for this endpoint
                            </p>
                          );
                        }

                        let parameters: string[] = [];
                        try {
                          const templateStr = typeof selectedEndpoint.bodyTemplate === 'string'
                            ? selectedEndpoint.bodyTemplate
                            : JSON.stringify(selectedEndpoint.bodyTemplate);
                          const template = JSON.parse(templateStr);
                          parameters = extractPlaceholdersFromObject(template);
                        } catch (e) {
                          console.error('Failed to parse bodyTemplate:', e);
                        }

                        if (parameters.length === 0) {
                          return (
                            <p className="text-xs text-muted-foreground">
                              No parameters found in endpoint template
                            </p>
                          );
                        }

                        return (
                          <div className="space-y-2">
                            {parameters.map((param) => (
                              <div key={param} className="flex items-center gap-2">
                                <Label className="text-xs min-w-[120px]">{param}</Label>
                                <Input
                                  placeholder="e.g., step_0.amount"
                                  value={parameterMapping[param] || ""}
                                  onChange={(e) => {
                                    setParameterMapping({
                                      ...parameterMapping,
                                      [param]: e.target.value
                                    });
                                  }}
                                  className="text-xs"
                                />
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Available data keys: step_0, step_1, step_2, etc. (based on step order)
                    </p>
                  </div>
                )}


                {/* OTP Configuration */}
                {stepType === "OTP" && (
                  <div className="space-y-4 border rounded-md p-4 bg-muted/50 border-border">
                    <h3 className="text-sm font-semibold flex items-center gap-2">
                      <LucideIcons.ShieldCheck className="h-4 w-4 text-muted-foreground" />
                      OTP Configuration
                    </h3>

                    <div className="bg-muted/50 p-3 rounded-md mb-2">
                      <p className="text-xs text-foreground">
                        OTP sending and validation services are handled automatically by the system.
                        Please configure the retry policy below.
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="otpTimeout">Timeout (ms)</Label>
                        <Input
                          id="otpTimeout"
                          type="number"
                          placeholder="30000"
                          value={timeoutMs}
                          onChange={(e) => setTimeoutMs(e.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="otpMaxRetries">Max Retries</Label>
                        <Input
                          id="otpMaxRetries"
                          type="number"
                          min="0"
                          max="5"
                          placeholder="3"
                          value={maxRetries}
                          onChange={(e) => setMaxRetries(e.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                )}


                {/* Validation/Post Transaction Configuration */}
                {(stepType === "VALIDATION" || stepType === "POST_TRANSACTION") && (
                  <div className="space-y-4 border rounded-md p-4 bg-muted/50 border-border">
                    <h3 className="text-sm font-semibold flex items-center gap-2">
                      {stepType === "VALIDATION" ? "Validation Service" : "Transaction Service"}
                    </h3>

                    {stepType === "VALIDATION" ? (
                      <div className="space-y-4">
                        <div className="grid grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <Label htmlFor="service">Service</Label>
                            <Select
                              value={selectedServiceId}
                              onValueChange={(value) => {
                                setSelectedServiceId(value);
                                setSelectedMethodId(""); // Reset method when service changes
                                setParameterMapping({});
                                setSelectedBillerType("");
                                setSelectedBillerEndpointId("");
                              }}
                            >
                              <SelectTrigger id="service">
                                <SelectValue placeholder="Select Service" />
                              </SelectTrigger>
                              <SelectContent>
                                {SYSTEM_SERVICES.map((service) => (
                                  <SelectItem key={service.id} value={service.id}>
                                    {service.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>

                          <div className="space-y-2">
                            <Label htmlFor="method">Method</Label>
                            <Select
                              value={selectedMethodId}
                              onValueChange={(value) => {
                                setSelectedMethodId(value);
                                // Auto-populate parameter mapping keys
                                const service = SYSTEM_SERVICES.find(s => s.id === selectedServiceId);
                                const method = service?.methods.find(m => m.id === value);
                                if (method) {
                                  const newMapping: Record<string, string> = {};
                                  method.params.forEach(param => {
                                    newMapping[param.name] = "";
                                  });
                                  setParameterMapping(newMapping);
                                }
                              }}
                              disabled={!selectedServiceId}
                            >
                              <SelectTrigger id="method">
                                <SelectValue placeholder="Select Method" />
                              </SelectTrigger>
                              <SelectContent>
                                {SYSTEM_SERVICES.find(s => s.id === selectedServiceId)?.methods.map((method) => (
                                  <SelectItem key={method.id} value={method.id}>
                                    {method.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>

                        {/* Special case for billers: Show Biller and Endpoint Selector */}
                        {selectedServiceId === "billers" && (
                          <div className="space-y-4 border-t pt-4 border-border">
                            <div className="grid grid-cols-2 gap-4">
                              <div className="space-y-2">
                                <Label htmlFor="valBiller">Biller *</Label>
                                <Select value={selectedBillerType} onValueChange={(value) => {
                                  setSelectedBillerType(value);
                                  setSelectedBillerEndpointId("");
                                  setParameterMapping({});
                                }}>
                                  <SelectTrigger>
                                    <SelectValue placeholder="Select Biller" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {billersData?.billers?.map((biller: any) => (
                                      <SelectItem key={biller.slug} value={biller.slug}>
                                        {biller.displayName || biller.name}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                              <div className="space-y-2">
                                <Label htmlFor="valEndpoint">Lookup Endpoint *</Label>
                                <Select
                                  value={selectedBillerEndpointId}
                                  onValueChange={(value) => {
                                    setSelectedBillerEndpointId(value);
                                    // Seed parameterMapping from path + bodyTemplate tokens
                                    // (lookup endpoints are typically GET calls with the
                                    // identifier in the path, not a body) + always include endpointId
                                    const ep = billersData?.billers
                                      ?.find((b: any) => b.slug === selectedBillerType)
                                      ?.endpoints?.find((e: any) => e.id === value);
                                    const tokens = extractPlaceholdersFromObject({
                                      path: ep?.path,
                                      bodyTemplate: ep?.bodyTemplate,
                                    });
                                    const newMapping: Record<string, string> = { endpointId: value };
                                    tokens.forEach((t: string) => { newMapping[t] = ""; });
                                    setParameterMapping(newMapping);
                                  }}
                                  disabled={!selectedBillerType}
                                >
                                  <SelectTrigger>
                                    <SelectValue placeholder="Select Endpoint" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {billersData?.billers
                                      ?.find((b: any) => b.slug === selectedBillerType)
                                      ?.endpoints
                                      ?.filter((ep: any) => ep.endpointType === "LOOKUP" || ep.endpointType === "VALIDATION")
                                      ?.map((ep: any) => (
                                        <SelectItem key={ep.id} value={ep.id}>
                                          {ep.name}
                                        </SelectItem>
                                      ))
                                    }
                                  </SelectContent>
                                </Select>
                              </div>
                            </div>

                            {/* Dynamic params + response fields from selected endpoint */}
                            {selectedBillerEndpointId && (() => {
                              const billerEndpoint = billersData?.billers
                                ?.find((b: any) => b.slug === selectedBillerType)
                                ?.endpoints?.find((ep: any) => ep.id === selectedBillerEndpointId);

                              const inputParams = extractPlaceholdersFromObject({
                                path: billerEndpoint?.path,
                                bodyTemplate: billerEndpoint?.bodyTemplate,
                              });

                              const outputFields = billerEndpoint?.responseMapping
                                ? Object.keys(billerEndpoint.responseMapping).filter((key) => !key.startsWith("__"))
                                : [];

                              return (
                                <div className="space-y-3">
                                  {inputParams.length > 0 && (
                                    <div className="space-y-2 border rounded-md p-3 bg-card">
                                      <Label className="text-xs font-semibold uppercase text-muted-foreground">Request Parameters</Label>
                                      <div className="grid gap-2">
                                        {inputParams.map((param: string) => (
                                          <div key={param} className="grid grid-cols-3 gap-2 items-center">
                                            <Label className="text-xs font-mono">{param}</Label>
                                            <Input
                                              placeholder="Value or {{variable}}"
                                              className="col-span-2 h-8 text-sm"
                                              value={parameterMapping[param] || ""}
                                              onChange={(e) => setParameterMapping({ ...parameterMapping, [param]: e.target.value })}
                                            />
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  )}

                                  {outputFields.length > 0 && (
                                    <div className="rounded-md border p-3 bg-muted/30">
                                      <Label className="text-xs font-semibold uppercase text-muted-foreground">Available Response Fields</Label>
                                      <p className="text-xs text-muted-foreground mt-1 mb-2">
                                        Reference these in later steps as <code className="bg-muted px-1 rounded">{"{{step_N_result.field}}"}</code>
                                      </p>
                                      <div className="flex flex-wrap gap-1">
                                        {outputFields.map((field: string) => (
                                          <code key={field} className="text-xs bg-muted px-1.5 py-0.5 rounded border">{field}</code>
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })()}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <Label htmlFor="transactionType">Transaction Type</Label>
                        <Select
                          value={selectedTransactionType}
                          onValueChange={(value) => {
                            setSelectedTransactionType(value);
                            // Auto-populate mapping based on type
                            const newMapping: Record<string, string> = {
                              amount: "",
                              description: "",
                              currency: regionCurrency ?? "",
                            };

                            if (["TRANSFER", "WALLET_TRANSFER", "FDH_BANK", "FDH_WALLET", "SELF"].includes(value)) {
                              newMapping["fromAccountNumber"] = "";
                              newMapping["toAccountNumber"] = "";
                            } else if (value === "EXTERNAL_BANK" || value === "EXTERNAL_WALLET") {
                              newMapping["fromAccountNumber"] = "";
                              newMapping["toAccountNumber"] = "";
                              newMapping["bankCode"] = "";
                            } else if (value === "DEBIT") {
                              newMapping["fromAccountNumber"] = "";
                            } else if (value === "CREDIT") {
                              newMapping["toAccountNumber"] = "";
                            }

                            setParameterMapping(newMapping);
                          }}
                        >
                          <SelectTrigger id="transactionType">
                            <SelectValue placeholder="Select Type" />
                          </SelectTrigger>
                          <SelectContent>
                            {TRANSACTION_TYPES.map((type) => (
                              <SelectItem key={type.value} value={type.value}>
                                {type.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}

                    {/* Parameter Mapping Section - Shared or conditional (billers uses its own dynamic block) */}
                    {(stepType === "VALIDATION" ? (selectedMethodId && selectedServiceId !== "billers") : selectedTransactionType) && (
                      <div className="space-y-4 pt-2">
                        <Label>Parameter Mapping</Label>
                        <div className="bg-card p-3 rounded border space-y-3">
                          <p className="text-xs text-muted-foreground mb-2">
                            Map existing variables to {stepType === "VALIDATION" ? "service parameters" : "transaction fields"}.
                          </p>
                          {Object.keys(parameterMapping).map((paramName) => {
                            const service = SYSTEM_SERVICES.find(s => s.id === selectedServiceId);
                            const method = service?.methods.find(m => m.id === selectedMethodId);
                            const paramDef = method?.params.find(p => p.name === paramName);

                            return (
                              <div key={paramName} className="grid grid-cols-3 gap-2 items-center">
                                <Label htmlFor={`param-${paramName}`} className="text-xs font-mono">{paramName}</Label>
                                { (paramDef as any)?.options ? (
                                  <Select 
                                    value={parameterMapping[paramName] || ""} 
                                    onValueChange={(value) => setParameterMapping({...parameterMapping, [paramName]: value})}
                                  >
                                    <SelectTrigger className="col-span-2 h-8 text-sm">
                                      <SelectValue placeholder={`Select ${paramName}`} />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {(paramDef as any).options.map((opt: any) => (
                                        <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                ) : (
                                  <Input
                                    id={`param-${paramName}`}
                                    placeholder="Value or {{variable}}"
                                    className="col-span-2 h-8 text-sm"
                                    value={parameterMapping[paramName]}
                                    onChange={(e) => setParameterMapping({
                                      ...parameterMapping,
                                      [paramName]: e.target.value
                                    })}
                                  />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="border-t border-border mt-4 pt-4 space-y-4">
                      <h4 className="text-sm font-semibold">Messages & Actions</h4>

                      <div className="space-y-2">
                        <Label htmlFor="successMessage">Success Message</Label>
                        <Input
                          id="successMessage"
                          placeholder="e.g. Validation successful!"
                          value={successMessage}
                          onChange={(e) => setSuccessMessage(e.target.value)}
                        />
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="failureMessage">Failure Message</Label>
                        <Input
                          id="failureMessage"
                          placeholder="e.g. Validation failed, please check inputs."
                          value={failureMessage}
                          onChange={(e) => setFailureMessage(e.target.value)}
                        />
                      </div>

                      <div className="flex items-center space-x-2 pt-2">
                        <Switch
                          id="popEnabled"
                          checked={popEnabled}
                          onCheckedChange={setPopEnabled}
                        />
                        <Label htmlFor="popEnabled">Enable Proof of Payment (POP)</Label>
                      </div>

                      {popEnabled && (
                        <div className="space-y-2 pl-6 border-l-2 border-border ml-1">
                          <Label htmlFor="popButtonName">POP Button Name</Label>
                          <Input
                            id="popButtonName"
                            placeholder="e.g. Download Receipt"
                            value={popButtonName}
                            onChange={(e) => setPopButtonName(e.target.value)}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Step Label */}
                <div className="space-y-2">
                  <Label htmlFor="label">Step Label *</Label>
                  <Input
                    id="label"
                    placeholder="e.g., Enter Amount"
                    value={stepLabel}
                    onChange={(e) => setStepLabel(e.target.value)}
                  />
                </div>








              </div>

            </div>
          </div>


          <DialogFooter className="p-6 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleCloseDialog}
              disabled={creating || updating}
            >
              {translate("common.actions.cancel")}
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={creating || updating || !stepType || !stepLabel}
            >
              {creating || updating
                ? editingStep
                  ? translate("common.state.updating")
                  : translate("common.state.creating")
                : editingStep
                  ? `${translate("common.actions.update")} ${translate("common.entities.step")}`
                  : `${translate("common.actions.create")} ${translate("common.entities.step")}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{translate("common.actions.delete")}</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget
                ? `Are you sure you want to delete "${deleteTarget.label}"?`
                : "Are you sure you want to delete this step?"}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDeleteTarget(null)}>
              {translate("common.actions.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={confirmDelete}
            >
              {translate("common.actions.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div >
  );
}
