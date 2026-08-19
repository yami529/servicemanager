"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { gql, useMutation, useQuery, useSubscription } from "@apollo/client";
import Link from "next/link";
import { toast } from "sonner";
import { translateStatusOneWord } from "@/lib/utils";
import { useApprovalMutation } from "@/hooks/use-approval-mutation";
import { useEntityApprovalLock } from "@/hooks/use-entity-approval-lock";
import { PendingApprovalBadge } from "@/components/approvals/pending-approval-badge";

import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button"
import { FdhActionButton } from "@/components/ui/fdh-action-button";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { ServerTablePage } from "@/components/ui/server-table-page";
import { useServerTablePage } from "@/hooks/use-server-table-page";
import { COMMON_TABLE_HEADERS, type DataTableColumn } from "@/components/data-table";
import { Calendar, ExternalLink, CheckCircle, Clock, XCircle, Bell, Ban, Loader2, ShieldCheck, Key } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/components/providers/i18n-provider";

const USER_DETAILS_QUERY = gql`
  query UserDetails($id: ID!) {
    mobileUser(id: $id) {
      id
      context
      username
      phoneNumber
      customerNumber
      isActive
      createdAt
      updatedAt
      isBlocked
      blockedAt
      blockReason
      isDeregistered
      deregisteredAt
      deregisteredByAdmin {
        id
        name
        email
      }
      deregisteredByClient {
        id
        name
      }
      onboardedBy
      onboardedByAdmin {
        id
        name
        email
      }
      registeredAtBranch {
        id
        branchCode
        name
      }
      profile {
        id
        firstName
        lastName
        email
        phone
        address
        city
        country
        zip
        profileImageUrl
        createdAt
        updatedAt
      }
    }
  }
`;

const BLOCK_USER_MUTATION = gql`
  mutation BlockMobileUser($input: BlockMobileUserInput!) {
    blockMobileUser(input: $input) {
      id
      isActive
      isBlocked
      blockedAt
      blockReason
    }
  }
`;

const UNBLOCK_USER_MUTATION = gql`
  mutation UnblockMobileUser($userId: ID!) {
    unblockMobileUser(userId: $userId) {
      id
      isActive
      isBlocked
    }
  }
`;

const ADMIN_TEST_PUSH_NOTIFICATION_MUTATION = gql`
  mutation AdminTestPushNotification($userId: ID!, $deviceId: String) {
    adminTestPushNotification(userId: $userId, deviceId: $deviceId)
  }
`;

const DEVICES_QUERY = gql`
  query GetUserDevices($userId: ID!, $page: Int, $pageSize: Int, $search: String) {
    mobileUserDevices(userId: $userId, page: $page, pageSize: $pageSize, search: $search) {
      data {
        id
        name
        model
        os
        deviceId
        fcmToken
        isActive
        lastUsedAt
        createdAt
      }
      pagination {
        page
        pageSize
        total
        totalPages
      }
    }
  }
`;

const APPROVE_DEVICE_MUTATION = gql`
  mutation ApproveDevice($deviceId: ID!) {
    approveDevice(deviceId: $deviceId)
  }
`;

const REVOKE_DEVICE_MUTATION = gql`
  mutation RevokeDevice($deviceId: ID!) {
    revokeDevice(deviceId: $deviceId)
  }
`;

const DELETE_DEVICE_MUTATION = gql`
  mutation DeleteDevice($deviceId: ID!) {
    deleteDevice(deviceId: $deviceId)
  }
`;

const RESET_MOBILE_USER_PASSWORD_MUTATION = gql`
  mutation ResetMobileUserPassword($userId: ID!, $resetMemorableWord: Boolean) {
    resetMobileUserPassword(input: { userId: $userId, resetMemorableWord: $resetMemorableWord }) {
      success
      tempPassword
      message
    }
  }
`;

const BENEFICIARIES_QUERY = gql`
  query GetBeneficiaries($userId: ID!, $type: String, $page: Int, $pageSize: Int, $search: String) {
    beneficiariesPaginated(userId: $userId, type: $type, page: $page, pageSize: $pageSize, search: $search) {
      data {
        id
        name
        beneficiaryType
        accountNumber
        externalBank {
          id
          name
          code
          type
        }
        externalBankType
        isActive
      }
      pagination {
        page
        pageSize
        total
        totalPages
      }
    }
  }
`;

const ACCOUNT_CATEGORIES_QUERY = gql`
  query GetAccountCategories {
    accountCategories {
      id
      category
      categoryName
    }
  }
`;

const ACCOUNTS_QUERY = gql`
  query GetUserAccounts($userId: ID!, $page: Int, $pageSize: Int, $search: String, $status: String, $category: String) {
    mobileUserAccounts(userId: $userId, page: $page, pageSize: $pageSize, search: $search, status: $status, category: $category) {
      data {
        id
        accountNumber
        accountName
        holderName
        accountType
        accountStatus
        currency
        categoryName
        categoryId
        balance
        nickName
        isPrimary
        isActive
        createdAt
      }
      pagination {
        page
        pageSize
        total
        totalPages
      }
    }
  }
`;

const ACCOUNTS_UPDATED_SUBSCRIPTION = gql`
  subscription AccountsUpdated($userId: ID!) {
    accountsUpdated(userId: $userId) {
      userId
    }
  }
`;

const TRIGGER_DISCOVERY_MUTATION = gql`
  mutation TriggerAccountDiscovery($userId: ID!) {
    triggerAccountDiscovery(userId: $userId) {
      success
      message
      accountsAdded
      accountsDeactivated
    }
  }
`;



const CREATE_PROFILE_MUTATION = gql`
  mutation CreateMobileUserProfile($input: CreateMobileUserProfileInput!) {
    createMobileUserProfile(input: $input) {
      id
      mobileUserId
      firstName
      lastName
      email
      phone
      address
      city
      country
      zip
      createdAt
      updatedAt
    }
  }
`;

const UPDATE_PROFILE_MUTATION = gql`
  mutation UpdateMobileUserProfile($input: UpdateMobileUserProfileInput!) {
    updateMobileUserProfile(input: $input) {
      id
      mobileUserId
      firstName
      lastName
      email
      phone
      address
      city
      country
      zip
      updatedAt
    }
  }
`;

const KYC_STATUS_QUERY = gql`
  query GetKycStatus($mobileUserId: Int!) {
    mobileUserKYC(mobileUserId: $mobileUserId) {
      id
      kycComplete
      kycVerifiedAt
      walletTier {
        name
      }
    }
  }
`;

type UserDetailsProps = {
  context: "MOBILE_BANKING" | "WALLET";
  backHref: string;
  title: string;
};

export function UserDetails({ context, backHref, title }: UserDetailsProps) {
  const { translate } = useI18n();
  const router = useRouter();
  const params = useParams();
  const id = params.id as string;

  const [lastTempPassword, setLastTempPassword] = useState<string | null>(null);
  const [testingPushForDeviceId, setTestingPushForDeviceId] = useState<string | null>(null);


  const [blockDialogOpen, setBlockDialogOpen] = useState(false);
  const [unblockDialogOpen, setUnblockDialogOpen] = useState(false);
  const [blockReason, setBlockReason] = useState("");

  const [resetPasswordDialogOpen, setResetPasswordDialogOpen] = useState(false);
  const [resetMemorableWord, setResetMemorableWord] = useState(false);

  const { isPending: isUserPendingApproval } = useEntityApprovalLock("MobileUser", id);

  // Account and device approval guards are now enforced on the backend

  const [deleteDeviceDialogOpen, setDeleteDeviceDialogOpen] = useState(false);
  const [deviceToDelete, setDeviceToDelete] = useState<any>(null);
  const [revokeDeviceDialogOpen, setRevokeDeviceDialogOpen] = useState(false);
  const [deviceToRevoke, setDeviceToRevoke] = useState<any>(null);

  const accountsTable = useServerTablePage({ defaultPageSize: 10 });
  const devicesTable = useServerTablePage({ defaultPageSize: 10 });
  const bankBeneficiariesTable = useServerTablePage({ defaultPageSize: 10 });
  const walletBeneficiariesTable = useServerTablePage({ defaultPageSize: 10 });

  const [accountStatusFilter, setAccountStatusFilter] = useState<string>("ALL");
  const [accountCategoryFilter, setAccountCategoryFilter] = useState<string>("ALL");

  const { data: accountCategoriesData } = useQuery(ACCOUNT_CATEGORIES_QUERY);

  const { data, loading, error, refetch } = useQuery(USER_DETAILS_QUERY, {
    variables: { id },
    skip: !id,
  });

  const {
    data: accountsData,
    loading: accountsLoading,
    refetch: refetchAccounts,
  } = useQuery(ACCOUNTS_QUERY, {
    variables: {
      userId: id,
      ...accountsTable.vars,
      status: accountStatusFilter !== "ALL" ? accountStatusFilter : undefined,
      category: accountCategoryFilter !== "ALL" ? accountCategoryFilter : undefined,
    },
    skip: !id || context !== "MOBILE_BANKING",
  });

  const {
    data: devicesData,
    loading: devicesLoading,
    refetch: refetchDevices,
  } = useQuery(DEVICES_QUERY, {
    variables: { userId: id, ...devicesTable.vars },
    skip: !id,
  });

  const { data: bankBeneficiariesData, loading: bankBeneficiariesLoading } = useQuery(
    BENEFICIARIES_QUERY,
    {
      variables: { userId: id, type: "BANK", ...bankBeneficiariesTable.vars },
      skip: !id,
    }
  );

  const { data: walletBeneficiariesData, loading: walletBeneficiariesLoading } = useQuery(
    BENEFICIARIES_QUERY,
    {
      variables: { userId: id, type: "WALLET", ...walletBeneficiariesTable.vars },
      skip: !id,
    }
  );

  const { data: kycData } = useQuery(KYC_STATUS_QUERY, {
    variables: { mobileUserId: parseInt(id || "0") },
    skip: !id || context !== "WALLET",
  });

  useSubscription(ACCOUNTS_UPDATED_SUBSCRIPTION, {
    variables: { userId: id! },
    skip: !id || context !== "MOBILE_BANKING",
    onData: () => { void refetchAccounts(); },
  });

  const [triggerDiscovery] = useMutation(TRIGGER_DISCOVERY_MUTATION);

  useEffect(() => {
    if (id && context === "MOBILE_BANKING") {
      triggerDiscovery({ variables: { userId: id } })
        .then((result) => {
          if (result.data?.triggerAccountDiscovery?.accountsAdded > 0) {
            void refetchAccounts();
          }
        })
        .catch(() => {});
    }
  }, [id, context, triggerDiscovery, refetchAccounts]);

  const [approveDevice, { loading: approvingDevice }] = useApprovalMutation(
    APPROVE_DEVICE_MUTATION,
    {
      checkSuccess: (data) => !!data?.approveDevice,
      successMessage: "mobileUsers.userDetails.devices.approved",
      onSuccess: () => { void refetchDevices(); },
    }
  );

  const [revokeDevice, { loading: revokingDevice }] = useApprovalMutation(
    REVOKE_DEVICE_MUTATION,
    {
      checkSuccess: (data) => !!data?.revokeDevice,
      successMessage: "mobileUsers.userDetails.devices.deactivated",
      onSuccess: () => {
        setRevokeDeviceDialogOpen(false);
        setDeviceToRevoke(null);
        void refetchDevices();
      },
      onApprovalRequired: () => {
        setRevokeDeviceDialogOpen(false);
        setDeviceToRevoke(null);
      },
    }
  );

  const [deleteDevice, { loading: deletingDevice }] = useApprovalMutation(
    DELETE_DEVICE_MUTATION,
    {
      checkSuccess: (data) => !!data?.deleteDevice,
      successMessage: "mobileUsers.userDetails.devices.deleted",
      onSuccess: () => {
        setDeleteDeviceDialogOpen(false);
        setDeviceToDelete(null);
        void refetchDevices();
      },
      onApprovalRequired: () => {
        setDeleteDeviceDialogOpen(false);
        setDeviceToDelete(null);
      },
    }
  );

  const [adminTestPushNotification, { loading: testingPush }] = useMutation(
    ADMIN_TEST_PUSH_NOTIFICATION_MUTATION,
    {
      onError: (err) => {
        toast.error(err.message || translate("mobileUsers.userDetails.devices.testPushFailed"));
      },
    }
  );

  const [resetMobileUserPassword, { loading: resettingPassword }] = useApprovalMutation(
    RESET_MOBILE_USER_PASSWORD_MUTATION,
    {
      checkSuccess: (data) => !!data?.resetMobileUserPassword?.success,
      successMessage: false,
      onSuccess: (data) => {
        const temp = data?.resetMobileUserPassword?.tempPassword;
        if (temp) setLastTempPassword(temp);
      },
    }
  );

  const [createProfile] = useApprovalMutation(CREATE_PROFILE_MUTATION, {
    checkSuccess: (data) => !!data?.createMobileUserProfile,
    successMessage: "mobileUsers.userDetails.profile.profileCreated",
    onSuccess: () => {
      setCreateProfileDialogOpen(false);
      setProfileForm({ firstName: "", lastName: "", email: "", phone: "", address: "", city: "", country: "", zip: "" });
      refetch();
    },
  });

  const [updateProfile] = useApprovalMutation(UPDATE_PROFILE_MUTATION, {
    checkSuccess: (data) => !!data?.updateMobileUserProfile,
    successMessage: "mobileUsers.userDetails.profile.profileUpdated",
    onSuccess: () => {
      setEditProfileDialogOpen(false);
      refetch();
    },
  });

  const [createProfileDialogOpen, setCreateProfileDialogOpen] = useState(false);
  const [creatingProfile, setCreatingProfile] = useState(false);
  const [profileForm, setProfileForm] = useState({
    firstName: "", lastName: "", email: "", phone: "", address: "", city: "", country: "", zip: "",
  });

  const [editProfileDialogOpen, setEditProfileDialogOpen] = useState(false);
  const [updatingProfile, setUpdatingProfile] = useState(false);
  const [editProfileForm, setEditProfileForm] = useState({
    firstName: "", lastName: "", email: "", phone: "", address: "", city: "", country: "", zip: "",
  });

  const [blockUser, { loading: blocking }] = useApprovalMutation(BLOCK_USER_MUTATION, {
    checkSuccess: (data) => !!data?.blockMobileUser,
    successMessage: "mobileUsers.toasts.blocked.title",
    onSuccess: () => { setBlockDialogOpen(false); setBlockReason(""); refetch(); },
    onApprovalRequired: () => { setBlockDialogOpen(false); setBlockReason(""); },
  });

  const [unblockUser, { loading: unblocking }] = useApprovalMutation(UNBLOCK_USER_MUTATION, {
    checkSuccess: (data) => !!data?.unblockMobileUser,
    successMessage: "mobileUsers.toasts.unblocked.title",
    onSuccess: () => { setUnblockDialogOpen(false); refetch(); },
    onApprovalRequired: () => { setUnblockDialogOpen(false); },
  });

  const handleBlockUser = async () => {
    await blockUser({ variables: { input: { userId: id, reason: blockReason || null } } });
  };

  const handleUnblockUser = async () => {
    await unblockUser({ variables: { userId: id } });
  };

  const handleResetPassword = async () => {
    await resetMobileUserPassword({ variables: { userId: id, resetMemorableWord } });
    setResetPasswordDialogOpen(false);
    setResetMemorableWord(false);
  };


  const handleTestPush = async (device: any) => {
    if (!device?.deviceId) {
      toast.error(translate("mobileUsers.userDetails.devices.deviceIdMissing"));
      return;
    }
    try {
      setTestingPushForDeviceId(device.deviceId);
      const result = await adminTestPushNotification({ variables: { userId: id, deviceId: device.deviceId } });
      if (result?.data?.adminTestPushNotification) {
        toast.success(translate("mobileUsers.userDetails.devices.testPushSent"));
      } else {
        toast.error(translate("mobileUsers.userDetails.devices.testPushFailed"));
      }
    } catch {}
    finally { setTestingPushForDeviceId(null); }
  };

  const handleApproveDevice = async (deviceId: string) => {
    await approveDevice({ variables: { deviceId } });
  };

  const handleRevokeDeviceClick = (device: any) => {
    setDeviceToRevoke(device);
    setRevokeDeviceDialogOpen(true);
  };

  const confirmRevokeDevice = async () => {
    if (!deviceToRevoke) return;
    await revokeDevice({ variables: { deviceId: deviceToRevoke.id } });
  };

  const handleDeleteDeviceClick = (device: any) => {
    setDeviceToDelete(device);
    setDeleteDeviceDialogOpen(true);
  };

  const confirmDeleteDevice = async () => {
    if (!deviceToDelete) return;
    await deleteDevice({ variables: { deviceId: deviceToDelete.id } });
  };

  const handleCreateProfile = async () => {
    setCreatingProfile(true);
    await createProfile({ variables: { input: { mobileUserId: parseInt(id as string), ...profileForm } } });
    setCreatingProfile(false);
  };

  const handleOpenEditProfile = () => {
    setEditProfileForm({
      firstName: user?.profile?.firstName ?? "",
      lastName: user?.profile?.lastName ?? "",
      email: user?.profile?.email ?? "",
      phone: user?.profile?.phone ?? "",
      address: user?.profile?.address ?? "",
      city: user?.profile?.city ?? "",
      country: user?.profile?.country ?? "",
      zip: user?.profile?.zip ?? "",
    });
    setEditProfileDialogOpen(true);
  };

  const handleUpdateProfile = async () => {
    setUpdatingProfile(true);
    await updateProfile({ variables: { input: { mobileUserId: parseInt(id as string), ...editProfileForm } } });
    setUpdatingProfile(false);
  };

  const user = data?.mobileUser;

  if (loading) {
    return (
      <div className="min-h-screen bg-background px-4 py-6">
        <p className="text-sm text-muted-foreground">{translate("common.state.loading")}</p>
      </div>
    );
  }

  if (error || !user) {
    return (
      <div className="min-h-screen bg-background px-4 py-6">
        <p className="text-sm text-destructive">User not found</p>
      </div>
    );
  }

  const createdAt = new Date(user.createdAt).toLocaleString();
  const updatedAt = user.updatedAt
    ? new Date(user.updatedAt).toLocaleString()
    : createdAt;

  const accounts = accountsData?.mobileUserAccounts?.data ?? [];
  const accountsPagination = accountsData?.mobileUserAccounts?.pagination;

  const devices = devicesData?.mobileUserDevices?.data ?? [];
  const devicesPagination = devicesData?.mobileUserDevices?.pagination;

  const bankBeneficiaries = bankBeneficiariesData?.beneficiariesPaginated?.data ?? [];
  const bankBeneficiariesPagination = bankBeneficiariesData?.beneficiariesPaginated?.pagination;

  const walletBeneficiaries = walletBeneficiariesData?.beneficiariesPaginated?.data ?? [];
  const walletBeneficiariesPagination = walletBeneficiariesData?.beneficiariesPaginated?.pagination;
  const primaryAccount = accounts.find((a: any) => a.isPrimary);
  const activeDevices = devices.filter((d: any) => d.isActive);
  const pendingDevices = devices.filter((d: any) => !d.isActive);

  const getBeneficiaryTypeLabel = (type: string) => {
    switch (type) {
      case "FDH_WALLET":
        return "FDH Wallet";
      case "EXTERNAL_WALLET":
        return "Other Wallet";
      case "FDH_BANK":
        return "FDH Bank";
      case "EXTERNAL_BANK":
        return "Other Bank";
      case "WALLET":
        return "Wallet";
      case "BANK_INTERNAL":
        return "Bank (Internal)";
      case "BANK_EXTERNAL":
        return "Bank (External)";
      default:
        return type;
    }
  };

  const getIdentifier = (beneficiary: any) => {
    // Phone numbers and account numbers are now both stored in accountNumber field
    return beneficiary.accountNumber || "-";
  };

  const basePath = context === "MOBILE_BANKING"
    ? "/mobile-banking/users"
    : "/wallet/users";

  // Define columns for Accounts table
  const accountsColumns: DataTableColumn<any>[] = [
    {
      id: "accountNumber",
      header: COMMON_TABLE_HEADERS.accountNumber,
      accessor: (row) => <span className="font-medium font-mono">{row.accountNumber}</span>,
      sortKey: "accountNumber",
    },
    {
      id: "holderName",
      header: COMMON_TABLE_HEADERS.holderName,
      accessor: (row) => row.holderName || row.accountName || "-",
      sortKey: "holderName",
    },
    {
      id: "type",
      header: COMMON_TABLE_HEADERS.type,
      accessor: (row) => (
        <Badge variant="outline" className="text-xs">
          {row.accountType || translate("common.labels.notAvailable")}
        </Badge>
      ),
    },
    {
      id: "category",
      header: COMMON_TABLE_HEADERS.category,
      accessor: (row) => (
        <div className="text-sm">
          {row.categoryName ? (
            <>
              <div className="font-medium">{row.categoryName}</div>
              {row.categoryId && (
                <div className="text-xs text-muted-foreground">{translate("common.labels.id")}: {row.categoryId}</div>
              )}
            </>
          ) : (
            <span className="text-gray-400 italic">{translate("common.labels.notAvailable")}</span>
          )}
        </div>
      ),
    },
    {
      id: "status",
      header: COMMON_TABLE_HEADERS.status,
      accessor: (row) => (
        <div className="flex flex-col gap-1">
          {row.isPrimary && (
            <StatusBadge status="PRIMARY" label={translateStatusOneWord("PRIMARY", translate, "PRIMARY")} tone="info" />
          )}
          {row.accountStatus && (
            <StatusBadge status={row.accountStatus} label={translateStatusOneWord(row.accountStatus, translate, row.accountStatus)} />
          )}
          {!row.isActive && (
            <StatusBadge status="INACTIVE" label={translateStatusOneWord("INACTIVE", translate, "INACTIVE")} />
          )}
        </div>
      ),
      alignCenter: true,
    },
    {
      id: "actions",
      header: COMMON_TABLE_HEADERS.actions,
      accessor: (row) => (
        <div className="flex justify-center">
          <FdhActionButton
            variant="view"
            size="sm"
            onClick={() => router.push(`/mobile-banking/accounts/${row.accountNumber}`)}
          >
            {translate("common.actions.details")}
          </FdhActionButton>
        </div>
      ),
    },
  ];

  // Define columns for Devices table
  const devicesColumns: DataTableColumn<any>[] = [
    {
      id: "name",
      header: COMMON_TABLE_HEADERS.deviceName,
      accessor: (row) => <span className="font-medium">{row.name || "Device"}</span>,
      sortKey: "name",
    },
    {
      id: "model",
      header: COMMON_TABLE_HEADERS.modelOs,
      accessor: (row) => (
        <span className="text-sm text-muted-foreground">
          {row.model || "Unknown"} • {row.os || "Unknown"}
        </span>
      ),
    },
    {
      id: "lastUsed",
      header: COMMON_TABLE_HEADERS.lastUsed,
      accessor: (row) => (
        row.lastUsedAt ? (
          <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Calendar size={16} />
            {new Date(row.lastUsedAt).toLocaleString(undefined, {
              year: "numeric",
              month: "short",
              day: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            })}
          </div>
        ) : (
          <span className="text-sm text-muted-foreground">Never</span>
        )
      ),
      sortKey: "lastUsedAt",
      alignCenter: true,
    },
    {
      id: "status",
      header: COMMON_TABLE_HEADERS.status,
      accessor: (row) =>
        row.isActive ? (
          <Badge variant="default" className="gap-1">
            <CheckCircle size={14} />
            {translate("common.status.active")}
          </Badge>
        ) : (
          <Badge variant="outline" className="gap-1">
            <Clock size={14} />
            {translate("common.status.pending")}
          </Badge>
        ),
      alignCenter: true,
    },
    {
      id: "actions",
      header: COMMON_TABLE_HEADERS.actions,
      accessor: (row) => (
        <div className="flex flex-wrap justify-center gap-2">
          {row.isActive && row.fcmToken && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleTestPush(row)}
              disabled={
                testingPush ||
                !row.deviceId ||
                testingPushForDeviceId === row.deviceId
              }
            >
              <Bell className="h-4 w-4 mr-2" />
              {translate("mobileUsers.userDetails.devices.testPush")}
            </Button>
          )}
          {!row.isActive && (
            <Button
              size="sm"
              variant="default"
              onClick={() => handleApproveDevice(row.id)}
              disabled={approvingDevice}
            >
              <CheckCircle className="h-4 w-4 mr-2" />
              {translate("mobileUsers.userDetails.devices.approve")}
            </Button>
          )}
          {row.isActive && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleRevokeDeviceClick(row)}
              disabled={revokingDevice}
            >
              <Ban className="h-4 w-4 mr-2" />
              {translate("mobileUsers.userDetails.devices.deactivate")}
            </Button>
          )}
          <Button
            size="sm"
            variant="destructive"
            onClick={() => handleDeleteDeviceClick(row)}
            disabled={deletingDevice}
          >
            <XCircle className="h-4 w-4 mr-2" />
            {translate("common.actions.delete")}
          </Button>
        </div>
      ),
    },
  ];

  // Define columns for Bank Beneficiaries table
  const bankBeneficiaryColumns: DataTableColumn<any>[] = [
    {
      id: "name",
      header: COMMON_TABLE_HEADERS.name,
      accessor: (row) => <span className="font-medium">{row.name}</span>,
      sortKey: "name",
    },
    {
      id: "type",
      header: COMMON_TABLE_HEADERS.type,
      accessor: (row) => (
        <Badge variant="outline" className="text-xs">
          {getBeneficiaryTypeLabel(row.beneficiaryType)}
        </Badge>
      ),
    },
    {
      id: "bank",
      header: COMMON_TABLE_HEADERS.bank,
      accessor: (row) => (
        <span className="text-sm text-muted-foreground">
          {row.externalBank?.name || (row.beneficiaryType.includes("FDH") ? "FDH" : "-")}
        </span>
      ),
    },
    {
      id: "accountNumber",
      header: COMMON_TABLE_HEADERS.accountNumber,
      accessor: (row) => (
        <span className="text-sm font-mono">{row.accountNumber || "-"}</span>
      ),
    },
    {
      id: "status",
      header: COMMON_TABLE_HEADERS.status,
      accessor: (row) => (
        <>
          {!row.isActive && (
            <Badge variant="destructive" className="gap-1">
              <XCircle size={14} />
              Inactive
            </Badge>
          )}
        </>
      ),
      alignCenter: true,
    },
  ];

  // Define columns for Wallet Beneficiaries table
  const walletBeneficiaryColumns: DataTableColumn<any>[] = [
    {
      id: "name",
      header: COMMON_TABLE_HEADERS.name,
      accessor: (row) => <span className="font-medium">{row.name}</span>,
      sortKey: "name",
    },
    {
      id: "type",
      header: COMMON_TABLE_HEADERS.type,
      accessor: (row) => (
        <Badge variant="outline" className="text-xs">
          {getBeneficiaryTypeLabel(row.beneficiaryType)}
        </Badge>
      ),
    },
    {
      id: "accountNumber",
      header: translate("mobileUsers.userDetails.beneficiaries.accountOrPhone"),
      accessor: (row) => (
        <span className="text-sm font-mono">{row.accountNumber || "-"}</span>
      ),
    },
    {
      id: "status",
      header: COMMON_TABLE_HEADERS.status,
      accessor: (row) => (
        <>
          {!row.isActive && (
            <Badge variant="destructive" className="gap-1">
              <XCircle size={14} />
              {translate("common.status.inactive")}
            </Badge>
          )}
        </>
      ),
      alignCenter: true,
    },
  ];

  return (
    <div className="min-h-screen bg-background px-4 py-6">
      <div className="max-w-full mx-auto space-y-6">

        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">{title}</h1>
          </div>
          <div className="flex items-center gap-2">
            <PendingApprovalBadge entityType="MobileUser" entityId={String(id)} />
            <FdhActionButton variant="back" size="sm" asChild>
              <a href={backHref}>{translate("common.actions.back")}</a>
            </FdhActionButton>
          </div>
        </div>

        {/* Profile Card */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-4">
                {/* Avatar — photo if uploaded, initials fallback */}
                <div className="relative h-16 w-16 shrink-0">
                  {user.profile?.profileImageUrl ? (
                    <img
                      src={user.profile.profileImageUrl}
                      alt={(user.profile?.firstName || user.username || user.phoneNumber || "User")}
                      className="h-full w-full rounded-full object-cover"
                    />
                  ) : (
                    <div className={`flex h-full w-full items-center justify-center rounded-full font-semibold text-base ${
                      user.isDeregistered ? "bg-muted text-muted-foreground" : user.isBlocked ? "bg-destructive/15 text-destructive" : "bg-primary/10 text-primary"
                    }`}>
                      {(user.profile?.firstName?.[0] || user.username?.[0] || user.phoneNumber?.[0] || "?").toUpperCase()}
                    </div>
                  )}
                </div>
                <div>
                  <CardTitle className="text-base">
                    {user.profile
                      ? `${user.profile.firstName || ""} ${user.profile.lastName || ""}`.trim() || translate("mobileUsers.userDetails.profile.title")
                      : user.username || user.phoneNumber || translate("mobileUsers.userDetails.profile.title")}
                  </CardTitle>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {user.username && `@${user.username}`}
                    {user.username && user.phoneNumber && " • "}
                    {user.phoneNumber}
                    {context === "WALLET" && user.customerNumber && ` • ${user.customerNumber}`}
                  </p>
                  {/* Single priority badge: blocked > inactive > active */}
                  <div className="mt-1.5">
                    {user.isDeregistered ? (
                      <StatusBadge status="inactive" label="Deregistered" size="sm" />
                    ) : user.isBlocked ? (
                      <StatusBadge status="blocked" label={translate("mobileUsers.status.blocked")} size="sm" />
                    ) : !user.isActive ? (
                      <StatusBadge status="inactive" label={translate("common.status.inactive")} size="sm" />
                    ) : (
                      <StatusBadge status="active" label={translate("common.status.active")} size="sm" />
                    )}
                  </div>
                </div>
              </div>
              {/* Actions inline with header */}
              <div className="flex shrink-0 flex-wrap gap-2">
                {!isUserPendingApproval && !user.isDeregistered && (
                  <FdhActionButton
                    variant="warning"
                    size="sm"
                    onClick={() => setResetPasswordDialogOpen(true)}
                    disabled={resettingPassword}
                    icon={<Key className="size-4" />}
                  >
                    {resettingPassword ? translate("common.actions.resetting") : translate("common.actions.resetPassword")}
                  </FdhActionButton>
                )}
                {!isUserPendingApproval && !user.isDeregistered && (
                  user.isBlocked ? (
                    <FdhActionButton variant="success" size="sm" onClick={() => setUnblockDialogOpen(true)} icon={<CheckCircle className="size-4" />}>
                      {translate("mobileUsers.actions.unblock")}
                    </FdhActionButton>
                  ) : (
                    <FdhActionButton variant="delete" size="sm" onClick={() => setBlockDialogOpen(true)} icon={<Ban className="size-4" />}>
                      {translate("mobileUsers.actions.block")}
                    </FdhActionButton>
                  )
                )}
                {user.profile ? (
                  <FdhActionButton variant="edit" size="sm" onClick={handleOpenEditProfile}>
                    {translate("mobileUsers.userDetails.profile.editProfile")}
                  </FdhActionButton>
                ) : (
                  <FdhActionButton variant="create" size="sm" onClick={() => setCreateProfileDialogOpen(true)}>
                    {translate("mobileUsers.userDetails.profile.createProfile")}
                  </FdhActionButton>
                )}
              </div>
            </div>

            {/* Block alert — shown immediately below the identity row */}
            {user.isBlocked && (
              <div className="flex items-start gap-3 rounded-md bg-destructive/10 border border-destructive/20 px-4 py-3 mt-3">
                <Ban className="h-4 w-4 text-destructive mt-0.5 shrink-0" />
                <div className="text-sm">
                  <span className="font-semibold text-destructive">
                    {translate("mobileUsers.status.blocked")}
                    {user.blockedAt && ` • ${new Date(user.blockedAt).toLocaleDateString()}`}
                  </span>
                  {user.blockReason && (
                    <p className="text-destructive/80 mt-0.5">{user.blockReason}</p>
                  )}
                </div>
              </div>
            )}

            {/* Deregistered alert */}
            {user.isDeregistered && (
              <div className="flex items-start gap-3 rounded-md bg-muted border border-border px-4 py-3 mt-3">
                <XCircle className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
                <div className="text-sm">
                  <span className="font-semibold text-foreground">
                    Deregistered
                    {user.deregisteredAt && ` • ${new Date(user.deregisteredAt).toLocaleDateString()}`}
                  </span>
                  {(user.deregisteredByAdmin || user.deregisteredByClient) && (
                    <p className="text-muted-foreground mt-0.5">
                      Deregistered by: {user.deregisteredByAdmin
                        ? (user.deregisteredByAdmin.name || user.deregisteredByAdmin.email)
                        : `${user.deregisteredByClient.name} (API Client)`}
                    </p>
                  )}
                </div>
              </div>
            )}
          </CardHeader>

          <CardContent>
            <div className="grid gap-6 md:grid-cols-3">
              {/* Account Info — non-profile fields only */}
              <div className="space-y-4">
                <h3 className="font-semibold text-sm">{translate("mobileUsers.userDetails.profile.basicInfo")}</h3>
                <div>
                  <span className="text-xs text-muted-foreground">{translate("common.table.columns.phone")}</span>
                  <p className="text-sm font-medium">{user.phoneNumber ?? "-"}</p>
                </div>
                {context === "MOBILE_BANKING" && user.customerNumber && (
                  <div>
                    <span className="text-xs text-muted-foreground">{translate("common.table.columns.customerNumber")}</span>
                    <p className="text-sm font-medium">{user.customerNumber}</p>
                  </div>
                )}
                {context === "MOBILE_BANKING" && primaryAccount && (
                  <div>
                    <span className="text-xs text-muted-foreground">{translate("common.labels.primary")}</span>
                    <p className="text-sm font-medium">
                      {primaryAccount.accountNumber}
                      {primaryAccount.accountName && (
                        <span className="text-muted-foreground"> ({primaryAccount.accountName})</span>
                      )}
                    </p>
                  </div>
                )}
                {context === "WALLET" && user.onboardedByAdmin && (
                  <div>
                    <span className="text-xs text-muted-foreground">{translate("mobileUsers.userDetails.profile.onboardedBy")}</span>
                    <p className="text-sm font-medium">{user.onboardedByAdmin.name || user.onboardedByAdmin.email}</p>
                  </div>
                )}
                {user.registeredAtBranch && (
                  <div>
                    <span className="text-xs text-muted-foreground">{translate("common.table.columns.branch")}</span>
                    <p className="text-sm font-medium">
                      {user.registeredAtBranch.name}
                      {user.registeredAtBranch.branchCode && (
                        <span className="text-muted-foreground"> ({user.registeredAtBranch.branchCode})</span>
                      )}
                    </p>
                  </div>
                )}
                <div className="pt-2 border-t">
                  <span className="text-xs text-muted-foreground">{translate("mobileUsers.userDetails.profile.memberSince")}</span>
                  <p className="text-sm font-medium">{createdAt}</p>
                </div>
              </div>

              {/* Personal Details */}
              <div className="space-y-4">
                <h3 className="font-semibold text-sm">{translate("mobileUsers.userDetails.profile.personalDetails")}</h3>
                {!user.profile ? (
                  <p className="text-sm text-muted-foreground italic">{translate("mobileUsers.userDetails.profile.noProfile")}</p>
                ) : (
                  <>
                    <div>
                      <span className="text-xs text-muted-foreground">{translate("mobileUsers.userDetails.profile.firstName")}</span>
                      <p className="text-sm font-medium">{user.profile.firstName || "-"}</p>
                    </div>
                    <div>
                      <span className="text-xs text-muted-foreground">{translate("mobileUsers.userDetails.profile.lastName")}</span>
                      <p className="text-sm font-medium">{user.profile.lastName || "-"}</p>
                    </div>
                    <div>
                      <span className="text-xs text-muted-foreground">{translate("common.table.columns.email")}</span>
                      <p className="text-sm font-medium">{user.profile.email || "-"}</p>
                    </div>
                    {/* Only show contact phone if it differs from the login phone */}
                    {user.profile.phone && user.profile.phone !== user.phoneNumber && (
                      <div>
                        <span className="text-xs text-muted-foreground">{translate("mobileUsers.userDetails.profile.contactPhone")}</span>
                        <p className="text-sm font-medium">{user.profile.phone}</p>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Address */}
              <div className="space-y-4">
                <h3 className="font-semibold text-sm">{translate("mobileUsers.userDetails.profile.addressInfo")}</h3>
                {!user.profile ? (
                  <p className="text-sm text-muted-foreground italic">{translate("mobileUsers.userDetails.profile.noProfile")}</p>
                ) : (
                  <>
                    <div>
                      <span className="text-xs text-muted-foreground">{translate("common.table.columns.location")}</span>
                      <p className="text-sm font-medium">{user.profile.address || "-"}</p>
                    </div>
                    <div>
                      <span className="text-xs text-muted-foreground">{translate("mobileUsers.userDetails.profile.city")}</span>
                      <p className="text-sm font-medium">{user.profile.city || "-"}</p>
                    </div>
                    <div>
                      <span className="text-xs text-muted-foreground">{translate("mobileUsers.userDetails.profile.country")}</span>
                      <p className="text-sm font-medium">{user.profile.country || "-"}</p>
                    </div>
                    <div>
                      <span className="text-xs text-muted-foreground">{translate("mobileUsers.userDetails.profile.zipCode")}</span>
                      <p className="text-sm font-medium">{user.profile.zip || "-"}</p>
                    </div>
                  </>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Wallet Information - Only for Wallet Users */}
        {context === "WALLET" && kycData?.mobileUserKYC && (
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-primary" />
                  {translate("mobileUsers.userDetails.kyc.walletAndKyc")}
                </CardTitle>
                <FdhActionButton variant="view" size="sm" asChild>
                  <Link href={`/wallet/kyc/${user.id}`}>
                    <ExternalLink className="h-4 w-4 mr-1" />
                    {translate("mobileUsers.userDetails.kyc.viewKyc")}
                  </Link>
                </FdhActionButton>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid gap-6 md:grid-cols-2">
                <div className="space-y-4">
                  <h3 className="font-semibold text-sm">{translate("mobileUsers.userDetails.kyc.walletTier")}</h3>
                  <div>
                    <span className="text-xs text-muted-foreground">{translate("mobileUsers.userDetails.kyc.tier")}</span>
                    <p className="text-sm font-medium">
                      {kycData.mobileUserKYC.walletTier?.name || "—"}
                    </p>
                  </div>
                </div>
                <div className="space-y-4">
                  <h3 className="font-semibold text-sm">{translate("mobileUsers.userDetails.kyc.kycStatus")}</h3>
                  <div>
                    <span className="text-xs text-muted-foreground">{translate("common.table.columns.status")}</span>
                    <div className="mt-1">
                      {kycData.mobileUserKYC.kycComplete ? (
                        <StatusBadge status="verified" size="sm" label={translate("common.status.verified")} />
                      ) : (
                        <StatusBadge status="pending" size="sm" label={translate("common.status.pending")} />
                      )}
                    </div>
                    {kycData.mobileUserKYC.kycVerifiedAt && (
                      <p className="text-xs text-muted-foreground mt-1">
                        {translate("mobileUsers.userDetails.kyc.verifiedOn")}{" "}
                        {new Date(kycData.mobileUserKYC.kycVerifiedAt).toLocaleDateString()}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Accounts Section - Only for Mobile Banking */}
        {context === "MOBILE_BANKING" && (
          <ServerTablePage
            compact
            table={accountsTable.tableProps}
            title={
              <div>
                <div>{translate("mobileUsers.userDetails.accounts.title")}</div>
                <p className="text-sm text-muted-foreground mt-1 font-normal">
                  {accountsPagination?.total === 1
                    ? translate("mobileUsers.userDetails.accounts.linkedCountOne").replace("{count}", "1")
                    : translate("mobileUsers.userDetails.accounts.linkedCount").replace("{count}", String(accountsPagination?.total ?? 0))}
                  {primaryAccount && ` • ${translate("common.status.primary")}: ${primaryAccount.accountNumber}`}
                </p>
              </div>
            }
            data={accounts}
            loading={accountsLoading}
            error={undefined}
            onRefetch={() => void refetchAccounts()}
            pagination={accountsPagination ? { page: accountsPagination.page, totalPages: accountsPagination.totalPages, total: accountsPagination.total } : undefined}
            columns={accountsColumns}
            rowNumberHeader="#"
            searchableKeys={["accountNumber", "accountName", "accountType", "categoryName"]}
            searchPlaceholder={translate("common.actions.searchPlaceholder")}
            initialSortKey="accountNumber"
            filters={[
              {
                type: "select",
                value: accountStatusFilter,
                options: [
                  { value: "ALL", label: translate("common.filters.allStatus") || "All Status" },
                  { value: "ACTIVE", label: translate("common.status.active") || "Active" },
                  { value: "INACTIVE", label: translate("common.status.inactive") || "Inactive" },
                  { value: "PRIMARY", label: translate("common.status.primary") || "Primary" },
                ],
                onChange: (v) => {
                  setAccountStatusFilter(v as string);
                  accountsTable.tableProps.onPageChange(1);
                },
              },
              {
                type: "select",
                value: accountCategoryFilter,
                options: [
                  { value: "ALL", label: translate("common.filters.allCategories") || "All Categories" },
                  ...(accountCategoriesData?.accountCategories?.map((cat: any) => ({
                    value: cat.category,
                    label: cat.categoryName || cat.category,
                  })) ?? []),
                ],
                onChange: (v) => {
                  setAccountCategoryFilter(v as string);
                  accountsTable.tableProps.onPageChange(1);
                },
              },
            ]}
          />
        )}

        {/* Devices Section */}
        <ServerTablePage
          compact
          table={devicesTable.tableProps}
          title={
            <div>
              <div>{translate("mobileUsers.userDetails.devices.title")}</div>
              <p className="text-sm text-muted-foreground mt-1 font-normal">
                {activeDevices.length === 1
                  ? translate("mobileUsers.userDetails.devices.activeDevice").replace("{count}", String(activeDevices.length))
                  : translate("mobileUsers.userDetails.devices.activeDevices").replace("{count}", String(activeDevices.length))}
                {pendingDevices.length > 0 &&
                  ` • ${pendingDevices.length === 1
                    ? translate("mobileUsers.userDetails.devices.pendingDevice").replace("{count}", String(pendingDevices.length))
                    : translate("mobileUsers.userDetails.devices.pendingDevices").replace("{count}", String(pendingDevices.length))}`}
              </p>
            </div>
          }
          data={devices}
          loading={devicesLoading}
          error={undefined}
          onRefetch={() => void refetchDevices()}
          pagination={devicesPagination ? { page: devicesPagination.page, totalPages: devicesPagination.totalPages, total: devicesPagination.total } : undefined}
          columns={devicesColumns}
          rowNumberHeader="#"
          searchableKeys={["name", "model", "os", "deviceId"]}
          searchPlaceholder={translate("common.actions.searchPlaceholder")}
          initialSortKey="lastUsedAt"
        />

        {/* Beneficiaries Sections */}
        <div className="grid gap-6 md:grid-cols-2">
          {/* Bank Beneficiaries */}
          <ServerTablePage
            compact
            table={bankBeneficiariesTable.tableProps}
            title={
              <div>
                <div>{translate("mobileUsers.userDetails.beneficiaries.bankTitle")}</div>
                <p className="text-sm text-muted-foreground mt-1 font-normal">
                  {bankBeneficiariesPagination?.total === 1
                    ? translate("common.labels.record").replace("{count}", "1")
                    : translate("common.labels.records").replace("{count}", String(bankBeneficiariesPagination?.total ?? 0))}
                </p>
              </div>
            }
            data={bankBeneficiaries}
            loading={bankBeneficiariesLoading}
            error={undefined}
            onRefetch={() => { /* refetch is automatic via vars change */ }}
            pagination={bankBeneficiariesPagination ? { page: bankBeneficiariesPagination.page, totalPages: bankBeneficiariesPagination.totalPages, total: bankBeneficiariesPagination.total } : undefined}
            columns={bankBeneficiaryColumns}
            searchableKeys={["name", "accountNumber"]}
            searchPlaceholder={translate("common.actions.searchPlaceholder")}
            initialSortKey="name"
            controls={
              <Button size="sm" variant="outline" asChild>
                <Link href={`${basePath}/${id}/beneficiaries?type=BANK`}>
                  <ExternalLink className="h-3 w-3 mr-1" />
                  {translate("common.actions.view")}
                </Link>
              </Button>
            }
          />

          {/* Wallet Beneficiaries */}
          <ServerTablePage
            compact
            table={walletBeneficiariesTable.tableProps}
            title={
              <div>
                <div>{translate("mobileUsers.userDetails.beneficiaries.walletTitle")}</div>
                <p className="text-sm text-muted-foreground mt-1 font-normal">
                  {walletBeneficiariesPagination?.total === 1
                    ? translate("common.labels.record").replace("{count}", "1")
                    : translate("common.labels.records").replace("{count}", String(walletBeneficiariesPagination?.total ?? 0))}
                </p>
              </div>
            }
            data={walletBeneficiaries}
            loading={walletBeneficiariesLoading}
            error={undefined}
            onRefetch={() => { /* refetch is automatic via vars change */ }}
            pagination={walletBeneficiariesPagination ? { page: walletBeneficiariesPagination.page, totalPages: walletBeneficiariesPagination.totalPages, total: walletBeneficiariesPagination.total } : undefined}
            columns={walletBeneficiaryColumns}
            searchableKeys={["name", "phoneNumber"]}
            searchPlaceholder={translate("common.actions.searchPlaceholder")}
            initialSortKey="name"
            controls={
              <Button size="sm" variant="outline" asChild>
                <Link href={`${basePath}/${id}/beneficiaries?type=WALLET`}>
                  <ExternalLink className="h-3 w-3 mr-1" />
                  {translate("common.actions.view")}
                </Link>
              </Button>
            }
          />
        </div>


        {/* Reset Password Dialog */}
        <AlertDialog open={resetPasswordDialogOpen} onOpenChange={setResetPasswordDialogOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{translate("common.actions.resetPassword")}</AlertDialogTitle>
              <AlertDialogDescription>
                Reset password for {user?.username || user?.phoneNumber || "this user"}.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="py-4 space-y-3">
              <div className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  id="resetMemorableWord"
                  checked={resetMemorableWord}
                  onChange={(e) => setResetMemorableWord(e.target.checked)}
                  className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                />
                <Label htmlFor="resetMemorableWord" className="text-sm font-normal cursor-pointer">
                  {translate("mobileUsers.userDetails.resetPassword.alsoResetMemorableWord")}
                </Label>
              </div>
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={resettingPassword}>{translate("common.actions.cancel")}</AlertDialogCancel>
              <AlertDialogAction
                onClick={(e) => {
                  e.preventDefault();
                  handleResetPassword();
                }}
                disabled={resettingPassword}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {resettingPassword && <Loader2 size={14} className="mr-2 animate-spin" />}
                {translate("common.actions.resetPassword")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Block User Dialog */}
        <AlertDialog open={blockDialogOpen} onOpenChange={setBlockDialogOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{translate("mobileUsers.dialogs.block.title")}</AlertDialogTitle>
              <AlertDialogDescription>
                {translate("mobileUsers.dialogs.block.description").replace("{name}", user?.username || user?.phoneNumber || "")}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="py-4">
              <Label htmlFor="blockReason">{translate("mobileUsers.dialogs.block.reasonLabel")}</Label>
              <Input
                id="blockReason"
                placeholder={translate("mobileUsers.dialogs.block.reasonPlaceholder")}
                value={blockReason}
                onChange={(e) => setBlockReason(e.target.value)}
                className="mt-2"
              />
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={blocking}>{translate("common.actions.cancel")}</AlertDialogCancel>
              <AlertDialogAction
                onClick={(e) => {
                  e.preventDefault();
                  handleBlockUser();
                }}
                disabled={blocking}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {blocking && <Loader2 size={14} className="mr-2 animate-spin" />}
                {translate("mobileUsers.actions.block")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Unblock User Dialog */}
        <AlertDialog open={unblockDialogOpen} onOpenChange={setUnblockDialogOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{translate("mobileUsers.dialogs.unblock.title")}</AlertDialogTitle>
              <AlertDialogDescription>
                {translate("mobileUsers.dialogs.unblock.description").replace("{name}", user?.username || user?.phoneNumber || "")}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={unblocking}>{translate("common.actions.cancel")}</AlertDialogCancel>
              <AlertDialogAction
                onClick={(e) => {
                  e.preventDefault();
                  handleUnblockUser();
                }}
                disabled={unblocking}
                className="bg-primary text-primary-foreground hover:bg-primary/90"
              >
                {unblocking && <Loader2 size={14} className="mr-2 animate-spin" />}
                {translate("mobileUsers.actions.unblock")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Delete Device Dialog */}
        <AlertDialog open={deleteDeviceDialogOpen} onOpenChange={setDeleteDeviceDialogOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{translate("mobileUsers.userDetails.devices.dialogs.delete.title")}</AlertDialogTitle>
              <AlertDialogDescription>
                {translate("mobileUsers.userDetails.devices.dialogs.delete.description").replace("{name}", deviceToDelete?.name || deviceToDelete?.model || "this device")}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deletingDevice}>{translate("common.actions.cancel")}</AlertDialogCancel>
              <AlertDialogAction
                onClick={(e) => {
                  e.preventDefault();
                  confirmDeleteDevice();
                }}
                disabled={deletingDevice}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {deletingDevice && <Loader2 size={14} className="mr-2 animate-spin" />}
                {translate("common.actions.delete")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Deactivate Device Dialog */}
        <AlertDialog open={revokeDeviceDialogOpen} onOpenChange={setRevokeDeviceDialogOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{translate("mobileUsers.userDetails.devices.dialogs.deactivate.title")}</AlertDialogTitle>
              <AlertDialogDescription>
                {translate("mobileUsers.userDetails.devices.dialogs.deactivate.description").replace("{name}", deviceToRevoke?.name || deviceToRevoke?.model || "this device")}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={revokingDevice}>{translate("common.actions.cancel")}</AlertDialogCancel>
              <AlertDialogAction
                onClick={(e) => {
                  e.preventDefault();
                  confirmRevokeDevice();
                }}
                disabled={revokingDevice}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {revokingDevice && <Loader2 size={14} className="mr-2 animate-spin" />}
                {translate("mobileUsers.userDetails.devices.deactivate")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Create Profile Dialog */}
        <Dialog open={createProfileDialogOpen} onOpenChange={setCreateProfileDialogOpen}>
          <DialogContent className="sm:max-w-[425px]">
            <DialogHeader>
              <DialogTitle>{translate("mobileUsers.userDetails.profile.createProfile")}</DialogTitle>
              <DialogDescription>
                {translate("mobileUsers.userDetails.profile.createProfileDesc")}
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="firstName">{translate("mobileUsers.userDetails.profile.firstName")}</Label>
                  <Input
                    id="firstName"
                    value={profileForm.firstName}
                    onChange={(e) => setProfileForm({ ...profileForm, firstName: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="lastName">{translate("mobileUsers.userDetails.profile.lastName")}</Label>
                  <Input
                    id="lastName"
                    value={profileForm.lastName}
                    onChange={(e) => setProfileForm({ ...profileForm, lastName: e.target.value })}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">{translate("common.table.columns.email")}</Label>
                <Input
                  id="email"
                  type="email"
                  value={profileForm.email}
                  onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="phone">{translate("mobileUsers.userDetails.profile.contactPhone")}</Label>
                <Input
                  id="phone"
                  value={profileForm.phone}
                  onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="address">{translate("common.table.columns.location")}</Label>
                <Input
                  id="address"
                  value={profileForm.address}
                  onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="city">{translate("mobileUsers.userDetails.profile.city")}</Label>
                  <Input
                    id="city"
                    value={profileForm.city}
                    onChange={(e) => setProfileForm({ ...profileForm, city: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="country">{translate("mobileUsers.userDetails.profile.country")}</Label>
                  <Input
                    id="country"
                    value={profileForm.country}
                    onChange={(e) => setProfileForm({ ...profileForm, country: e.target.value })}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="zip">{translate("mobileUsers.userDetails.profile.zipCode")}</Label>
                <Input
                  id="zip"
                  value={profileForm.zip}
                  onChange={(e) => setProfileForm({ ...profileForm, zip: e.target.value })}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" className="text-muted-foreground" onClick={() => setCreateProfileDialogOpen(false)} disabled={creatingProfile}>
                {translate("common.actions.cancel")}
              </Button>
              <Button onClick={handleCreateProfile} disabled={creatingProfile}>
                {creatingProfile && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {translate("mobileUsers.userDetails.profile.createProfile")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Edit Profile Dialog */}
        <Dialog open={editProfileDialogOpen} onOpenChange={setEditProfileDialogOpen}>
          <DialogContent className="sm:max-w-[425px]">
            <DialogHeader>
              <DialogTitle>{translate("mobileUsers.userDetails.profile.editProfile")}</DialogTitle>
              <DialogDescription>
                {translate("mobileUsers.userDetails.profile.editProfileDesc")}
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="edit-firstName">{translate("mobileUsers.userDetails.profile.firstName")}</Label>
                  <Input
                    id="edit-firstName"
                    value={editProfileForm.firstName}
                    onChange={(e) => setEditProfileForm({ ...editProfileForm, firstName: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-lastName">{translate("mobileUsers.userDetails.profile.lastName")}</Label>
                  <Input
                    id="edit-lastName"
                    value={editProfileForm.lastName}
                    onChange={(e) => setEditProfileForm({ ...editProfileForm, lastName: e.target.value })}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-email">{translate("common.table.columns.email")}</Label>
                <Input
                  id="edit-email"
                  type="email"
                  value={editProfileForm.email}
                  onChange={(e) => setEditProfileForm({ ...editProfileForm, email: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-phone">{translate("mobileUsers.userDetails.profile.contactPhone")}</Label>
                <Input
                  id="edit-phone"
                  value={editProfileForm.phone}
                  onChange={(e) => setEditProfileForm({ ...editProfileForm, phone: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-address">{translate("common.table.columns.location")}</Label>
                <Input
                  id="edit-address"
                  value={editProfileForm.address}
                  onChange={(e) => setEditProfileForm({ ...editProfileForm, address: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="edit-city">{translate("mobileUsers.userDetails.profile.city")}</Label>
                  <Input
                    id="edit-city"
                    value={editProfileForm.city}
                    onChange={(e) => setEditProfileForm({ ...editProfileForm, city: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-country">{translate("mobileUsers.userDetails.profile.country")}</Label>
                  <Input
                    id="edit-country"
                    value={editProfileForm.country}
                    onChange={(e) => setEditProfileForm({ ...editProfileForm, country: e.target.value })}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-zip">{translate("mobileUsers.userDetails.profile.zipCode")}</Label>
                <Input
                  id="edit-zip"
                  value={editProfileForm.zip}
                  onChange={(e) => setEditProfileForm({ ...editProfileForm, zip: e.target.value })}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" className="text-muted-foreground" onClick={() => setEditProfileDialogOpen(false)} disabled={updatingProfile}>
                {translate("common.actions.cancel")}
              </Button>
              <Button onClick={handleUpdateProfile} disabled={updatingProfile}>
                {updatingProfile && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {translate("common.actions.save")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
