'use client';

import { useState } from 'react';
import { useQuery, gql } from '@apollo/client';
import Link from 'next/link';
import { toast } from 'sonner';
import { TablePageCard } from '@/components/ui/table-page-card';
import { FdhActionButton } from '@/components/ui/fdh-action-button';
import { DataTable, type DataTableColumn, COMMON_TABLE_HEADERS } from '@/components/data-table';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/status-badge';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog, DialogContent, DialogDescription,
  DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useApprovalMutation } from '@/hooks/use-approval-mutation';
import { useApprovalActions } from '@/hooks/use-approval-actions';
import { useEntityTypeLockSubscription } from '@/hooks/use-entity-type-lock-subscription';
import { ApprovalGuardedActions } from '@/components/approvals/approval-guard';
import { ApprovalTable } from '@/components/approvals/approval-table';
import { ApprovalDetailDialog } from '@/components/approvals/approval-detail-dialog';
import { RejectReasonDialog } from '@/components/approvals/reject-reason-dialog';
import { useI18n } from '@/components/providers/i18n-provider';
import { ApprovalRequestType, ApprovalRequestStatus } from '@/lib/approval/types';

const GET_MERCHANTS = gql`
  query GetMerchants($page: Int, $pageSize: Int, $search: String, $isActive: Boolean) {
    merchants(page: $page, pageSize: $pageSize, search: $search, isActive: $isActive) {
      items {
        id
        name
        description
        paymentAccountNumber
        customerNumber
        isActive
        createdAt
        kyc {
          kycComplete
        }
        approvalLock {
          requestId
          type
          currentLevel
          requiredLevels
          requestedBy { name email }
        }
      }
      totalCount
    }
  }
`;

const PENDING_MERCHANT_CREATES_QUERY = gql`
  query PendingMerchantCreates($type: ApprovalRequestType, $status: ApprovalRequestStatus, $limit: Int) {
    approvalRequests(type: $type, status: $status, limit: $limit) {
      requests {
        id
        type
        status
        targetEntityType
        targetEntityId
        requestedBy {
          name
          email
        }
        requestedAt
        currentLevel
        requiredLevels
        expiresAt
        payload
        executedAt
        executionResult
        executionError
        votes {
          id
          approver {
            name
            email
          }
          level
          action
          note
          createdAt
        }
      }
      total
    }
  }
`;

const CREATE_MERCHANT = gql`
  mutation CreateMerchant($input: CreateMerchantInput!) {
    createMerchant(input: $input) {
      id
      name
      description
      paymentAccountNumber
      customerNumber
      isActive
    }
  }
`;

const UPDATE_MERCHANT = gql`
  mutation UpdateMerchant($id: ID!, $input: UpdateMerchantInput!) {
    updateMerchant(id: $id, input: $input) {
      id
      name
      description
      paymentAccountNumber
      customerNumber
      isActive
    }
  }
`;

const DELETE_MERCHANT = gql`
  mutation DeleteMerchant($id: ID!) {
    deleteMerchant(id: $id)
  }
`;

interface Merchant {
  id: string;
  name: string;
  description: string | null;
  paymentAccountNumber: string | null;
  customerNumber: string;
  isActive: boolean;
  createdAt: string;
  kyc: { kycComplete: boolean } | null;
  approvalLock?: {
    requestId: string;
    type: string;
    currentLevel: number;
    requiredLevels: number;
    requestedBy: { name: string | null; email: string };
  } | null;
}

export default function MerchantsPage() {
  const { translate } = useI18n();
  const [search, setSearch] = useState('');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [selectedMerchant, setSelectedMerchant] = useState<Merchant | null>(null);

  // Pending approval state
  const [selectedPendingRequest, setSelectedPendingRequest] = useState<any>(null);
  const [pendingDetailOpen, setPendingDetailOpen] = useState(false);
  const [rejectReasonOpen, setRejectReasonOpen] = useState(false);

  // Form state
  const [formName, setFormName] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formPaymentAccount, setFormPaymentAccount] = useState('');
  const [formCustomerNumber, setFormCustomerNumber] = useState('');
  const [formIsActive, setFormIsActive] = useState(true);

  const { data, loading, error, refetch } = useQuery(GET_MERCHANTS, {
    variables: { page: 1, pageSize: 20, search, isActive: undefined },
  });

  const { data: pendingCreatesData, loading: pendingCreatesLoading, refetch: refetchPendingCreates } = useQuery(PENDING_MERCHANT_CREATES_QUERY, {
    variables: { 
      type: ApprovalRequestType.MERCHANT_CREATE, 
      status: ApprovalRequestStatus.PENDING, 
      limit: 50 
    },
  });

  useEntityTypeLockSubscription('Merchant', 'Merchant');

  const {
    handleApprove,
    handleReject,
    handleCancel,
    isApproving,
    isRejecting,
    isCanceling,
  } = useApprovalActions({
    onRefetch: async () => {
      await refetchPendingCreates();
      await refetch();
    },
  });

  const [createMerchant, { loading: creating }] = useApprovalMutation(CREATE_MERCHANT, {
    checkSuccess: (data) => !!data?.createMerchant,
    successMessage: 'common.messages.createdSuccessfully',
    onSuccess: () => {
      setIsCreateOpen(false);
      resetForm();
      refetch();
    },
    onApprovalRequired: () => {
      setIsCreateOpen(false);
      setTimeout(() => {
        resetForm();
        refetchPendingCreates();
      }, 100);
    },
  });

  const [updateMerchant, { loading: updating }] = useApprovalMutation(UPDATE_MERCHANT, {
    checkSuccess: (data) => !!data?.updateMerchant,
    successMessage: 'common.messages.updatedSuccessfully',
    onSuccess: () => {
      setIsEditOpen(false);
      setSelectedMerchant(null);
      refetch();
    },
    onApprovalRequired: () => {
      setIsEditOpen(false);
      setTimeout(() => {
        setSelectedMerchant(null);
        refetchPendingCreates();
      }, 100);
    },
  });

  const [deleteMerchant, { loading: deleting }] = useApprovalMutation(DELETE_MERCHANT, {
    checkSuccess: (data) => data?.deleteMerchant === true,
    successMessage: 'common.messages.deletedSuccessfully',
    onSuccess: () => {
      setIsDeleteOpen(false);
      setSelectedMerchant(null);
      refetch();
    },
    onApprovalRequired: () => {
      setIsDeleteOpen(false);
      setTimeout(() => {
        setSelectedMerchant(null);
        refetchPendingCreates();
      }, 100);
    },
  });

  const resetForm = () => {
    setFormName('');
    setFormDescription('');
    setFormPaymentAccount('');
    setFormCustomerNumber('');
    setFormIsActive(true);
  };

  const openCreateDialog = () => {
    resetForm();
    setIsCreateOpen(true);
  };

  const openEditDialog = (merchant: Merchant) => {
    setSelectedMerchant(merchant);
    setFormName(merchant.name);
    setFormDescription(merchant.description || '');
    setFormPaymentAccount(merchant.paymentAccountNumber || '');
    setFormCustomerNumber(merchant.customerNumber || '');
    setFormIsActive(merchant.isActive);
    setIsEditOpen(true);
  };

  const openDeleteDialog = (merchant: Merchant) => {
    setSelectedMerchant(merchant);
    setIsDeleteOpen(true);
  };

  const handleCreate = async () => {
    if (!formName.trim()) {
      toast.error(translate('merchants.messages.nameRequired'));
      return;
    }
    await createMerchant({
      variables: {
        input: {
          name: formName.trim(),
          description: formDescription || undefined,
          paymentAccountNumber: formPaymentAccount || undefined,
          customerNumber: formCustomerNumber || undefined,
          isActive: formIsActive,
        },
      },
    });
  };

  const handleEdit = async () => {
    if (!selectedMerchant) return;
    if (!formName.trim()) {
      toast.error(translate('merchants.messages.nameRequired'));
      return;
    }
    await updateMerchant({
      variables: {
        id: selectedMerchant.id,
        input: {
          name: formName.trim(),
          description: formDescription || undefined,
          paymentAccountNumber: formPaymentAccount || undefined,
          customerNumber: formCustomerNumber || undefined,
          isActive: formIsActive,
        },
      },
    });
  };

  const handleDelete = async () => {
    if (!selectedMerchant) return;
    await deleteMerchant({ variables: { id: selectedMerchant.id } });
  };

  const openPendingDetail = (request: any) => {
    setSelectedPendingRequest(request);
    setPendingDetailOpen(true);
  };

  const onApprovePending = async (id: string, note?: string) => {
    const success = await handleApprove(id, 'Merchant Create', note);
    if (success) setPendingDetailOpen(false);
  };

  const onRejectPending = async (reason: string) => {
    if (!selectedPendingRequest) return;
    const success = await handleReject(selectedPendingRequest.id, 'Merchant Create', reason);
    if (success) {
      setRejectReasonOpen(false);
      setPendingDetailOpen(false);
    }
  };

  const onCancelPending = async (id: string) => {
    const success = await handleCancel(id, 'Merchant Create');
    if (success) setPendingDetailOpen(false);
  };

  const merchants: Merchant[] = data?.merchants.items || [];
  const totalCount = data?.merchants.totalCount || 0;
  const pendingCreates = pendingCreatesData?.approvalRequests?.requests ?? [];
  const pendingCreatesCount = pendingCreatesData?.approvalRequests?.total ?? 0;

  const columns: DataTableColumn<Merchant>[] = [
    {
      id: 'name',
      header: translate('merchants.columns.name'),
      accessor: (row) => <span className="font-medium">{row.name}</span>,
      sortKey: 'name',
    },
    {
      id: 'account',
      header: translate('merchants.columns.account'),
      accessor: (row) => row.paymentAccountNumber || '—',
    },
    {
      id: 'status',
      header: translate('merchants.columns.status'),
      accessor: (row) => (
        <StatusBadge 
          status={row.isActive ? 'success' : 'inactive'} 
          label={row.isActive ? translate('merchants.status.active') : translate('merchants.status.inactive')}
        />
      ),
      alignCenter: true,
    },
    {
      id: 'kyc',
      header: translate('merchants.columns.kyc'),
      accessor: (row) => (
        <StatusBadge
          status={row.kyc?.kycComplete ? 'success' : 'warning'}
          label={row.kyc?.kycComplete ? translate('merchants.status.verified') : translate('merchants.status.pending')}
        />
      ),
      alignCenter: true,
    },
    {
      id: 'actions',
      header: translate('merchants.columns.actions'),
      accessor: (row) => (
        <ApprovalGuardedActions entityType="Merchant" entityId={row.id} lock={row.approvalLock ?? null}>
          <FdhActionButton variant="view" size="sm" asChild>
            <Link href={`/merchants/${row.id}`}>{translate('common.actions.details')}</Link>
          </FdhActionButton>
          <FdhActionButton variant="edit" size="sm" onClick={() => openEditDialog(row)}>
            {translate('common.actions.edit')}
          </FdhActionButton>
          <FdhActionButton variant="delete" size="sm" onClick={() => openDeleteDialog(row)}>
            {translate('common.actions.delete')}
          </FdhActionButton>
        </ApprovalGuardedActions>
      ),
    },
  ];

  return (
    <>
      <TablePageCard
        title={
          <div>
            <span>{translate('merchants.title')}</span>
            <p className="mt-1 text-sm text-muted-foreground font-normal">
              {totalCount > 0 && translate('merchants.totalMerchants').replace('{count}', totalCount.toString())}
            </p>
          </div>
        }
        controls={
          <>
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              {translate('common.actions.refresh')}
            </Button>
            <FdhActionButton variant="create" size="sm" onClick={openCreateDialog}>
              {translate('merchants.dialogs.create.submit')}
            </FdhActionButton>
          </>
        }
        error={error?.message}
      >
        <DataTable
          data={merchants}
          columns={columns}
          searchableKeys={['name', 'paymentAccountNumber']}
          onSearch={(query) => setSearch(query)}
          pageSize={20}
          showRowNumbers
          searchPlaceholder={translate('merchants.searchPlaceholder')}
        />

        {/* Pending Merchant Creations */}
        {pendingCreatesCount > 0 && (
          <div className="mt-6">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Badge variant="secondary" className="bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400">
                      {pendingCreatesCount}
                    </Badge>
                    {translate('merchants.pendingCreations.title')}
                  </CardTitle>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {translate('merchants.pendingCreations.description')}
                  </p>
                </div>
              </CardHeader>
              <CardContent>
                <ApprovalTable
                  requests={pendingCreates}
                  onView={openPendingDetail}
                  showApprove
                  showReject
                  showCancel
                />
              </CardContent>
            </Card>
          </div>
        )}
      </TablePageCard>

      {/* Create Dialog */}
      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{translate('merchants.dialogs.create.title')}</DialogTitle>
            <DialogDescription>{translate('merchants.dialogs.create.description')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="create-name">{translate('merchants.form.name')}</Label>
              <Input id="create-name" value={formName} onChange={(e) => setFormName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="create-description">{translate('merchants.form.description')}</Label>
              <Textarea id="create-description" rows={3} value={formDescription} onChange={(e) => setFormDescription(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="create-paymentAccount">{translate('merchants.form.paymentAccount')}</Label>
              <Input id="create-paymentAccount" value={formPaymentAccount} onChange={(e) => setFormPaymentAccount(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="create-customerNumber">{translate('merchants.form.customerNumber')}</Label>
              <Input id="create-customerNumber" value={formCustomerNumber} onChange={(e) => setFormCustomerNumber(e.target.value)} />
            </div>
            <div className="flex items-center gap-3">
              <Switch id="create-isActive" checked={formIsActive} onCheckedChange={setFormIsActive} />
              <Label htmlFor="create-isActive">{translate('merchants.form.isActive')}</Label>
            </div>
          </div>
          <DialogFooter>
            <FdhActionButton variant="cancel" onClick={() => setIsCreateOpen(false)}>
              {translate('common.actions.cancel')}
            </FdhActionButton>
            <FdhActionButton variant="create" onClick={handleCreate} disabled={creating}>
              {translate('merchants.dialogs.create.submit')}
            </FdhActionButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{translate('merchants.dialogs.edit.title')}</DialogTitle>
            <DialogDescription>{translate('merchants.dialogs.edit.description')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="edit-name">{translate('merchants.form.name')}</Label>
              <Input id="edit-name" value={formName} onChange={(e) => setFormName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-description">{translate('merchants.form.description')}</Label>
              <Textarea id="edit-description" rows={3} value={formDescription} onChange={(e) => setFormDescription(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-paymentAccount">{translate('merchants.form.paymentAccount')}</Label>
              <Input id="edit-paymentAccount" value={formPaymentAccount} onChange={(e) => setFormPaymentAccount(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-customerNumber">{translate('merchants.form.customerNumber')}</Label>
              <Input id="edit-customerNumber" value={formCustomerNumber} onChange={(e) => setFormCustomerNumber(e.target.value)} />
            </div>
            <div className="flex items-center gap-3">
              <Switch id="edit-isActive" checked={formIsActive} onCheckedChange={setFormIsActive} />
              <Label htmlFor="edit-isActive">{translate('merchants.form.isActive')}</Label>
            </div>
          </div>
          <DialogFooter>
            <FdhActionButton variant="cancel" onClick={() => setIsEditOpen(false)}>
              {translate('common.actions.cancel')}
            </FdhActionButton>
            <FdhActionButton variant="submit" onClick={handleEdit} disabled={updating}>
              {translate('merchants.dialogs.edit.submit')}
            </FdhActionButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Dialog */}
      <AlertDialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{translate('merchants.dialogs.delete.title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {translate('merchants.dialogs.delete.description')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setIsDeleteOpen(false)}>
              {translate('common.actions.cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground"
            >
              {deleting ? translate('common.state.updating') : translate('merchants.dialogs.delete.submit')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Pending Approval Detail Dialog */}
      {selectedPendingRequest && (
        <ApprovalDetailDialog
          open={pendingDetailOpen}
          onOpenChange={setPendingDetailOpen}
          request={selectedPendingRequest}
          onApprove={onApprovePending}
          onReject={() => setRejectReasonOpen(true)}
          onCancel={onCancelPending}
          isApproving={isApproving}
          isRejecting={isRejecting}
          isCanceling={isCanceling}
        />
      )}

      <RejectReasonDialog
        open={rejectReasonOpen}
        onOpenChange={setRejectReasonOpen}
        onReject={onRejectPending}
        disabled={isRejecting}
      />
    </>
  );
}
