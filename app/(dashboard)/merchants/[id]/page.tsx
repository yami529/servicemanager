'use client';

import { useState } from 'react';
import { useQuery, useMutation, gql } from '@apollo/client';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'sonner';
import { ArrowLeft, CheckCircle, ImageIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FdhActionButton } from '@/components/ui/fdh-action-button';
import { DataTable, type DataTableColumn, COMMON_TABLE_HEADERS } from '@/components/data-table';
import { StatusBadge } from '@/components/ui/status-badge';
import { useApprovalMutation } from '@/hooks/use-approval-mutation';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

const GET_MERCHANT = gql`
  query GetMerchant($id: ID!) {
    merchant(id: $id) {
      id
      name
      description
      paymentAccountNumber
      customerNumber
      isActive
      createdAt
      updatedAt
      kyc {
        id
        idNumber
        dateOfRegistration
        idImage
        kycComplete
        kycVerifiedAt
        formSubmissions {
          id
          formName
          responses
          createdAt
        }
      }
      accounts {
        id
        accountNumber
        accountName
        accountType
        currency
        isPrimary
        isActive
        createdAt
      }
      globalRequirements {
        id
        formId
        position
        isRequired
        form {
          id
          name
        }
      }
      requiredForms {
        id
        formId
        position
        form {
          id
          name
        }
      }
    }
  }
`;

const UPDATE_MERCHANT = gql`
  mutation UpdateMerchant($id: ID!, $input: UpdateMerchantInput!) {
    updateMerchant(id: $id, input: $input) {
      id
      name
      isActive
    }
  }
`;

const VERIFY_KYC = gql`
  mutation VerifyMerchantKYC($merchantId: ID!) {
    verifyMerchantKYC(merchantId: $merchantId) {
      id
      kycComplete
      kycVerifiedAt
    }
  }
`;

const GET_MOBILE_USERS_BY_CUSTOMER_NUMBER = gql`
  query GetMobileUsersByCustomerNumber($customerNumber: String!) {
    mobileUsers(customerNumber: $customerNumber) {
      data {
        id
        username
        phoneNumber
        customerNumber
        isActive
        context
      }
    }
  }
`;

const DEREGISTER_MOBILE_USER = gql`
  mutation DeregisterMobileUser($userId: ID!) {
    deregisterMobileUser(userId: $userId) {
      id
      isDeregistered
      isActive
    }
  }
`;

const REMOVE_MERCHANT_ACCOUNT = gql`
  mutation RemoveMerchantAccount($id: ID!) {
    removeMerchantAccount(id: $id)
  }
`;

const SET_PRIMARY_MERCHANT_ACCOUNT = gql`
  mutation SetPrimaryMerchantAccount($id: ID!) {
    setPrimaryMerchantAccount(id: $id) {
      id
      accountNumber
      isPrimary
    }
  }
`;

const PULL_MERCHANT_ACCOUNTS = gql`
  mutation PullMerchantAccounts($merchantId: ID!) {
    pullMerchantAccounts(merchantId: $merchantId) {
      success
      message
      accountsAdded
    }
  }
`;

interface MerchantAccount {
  id: string;
  accountNumber: string;
  accountName: string | null;
  accountType: string | null;
  currency: string;
  isPrimary: boolean;
  isActive: boolean;
  createdAt: string;
}

export default function MerchantDetailPage() {
  const router = useRouter();
  const params = useParams();
  const id = params.id as string;
  const [activeTab, setActiveTab] = useState('overview');
  const [showVerifyDialog, setShowVerifyDialog] = useState(false);

  const { data, loading, error, refetch } = useQuery(GET_MERCHANT, {
    variables: { id },
  });

  const [updateMerchant] = useApprovalMutation(UPDATE_MERCHANT, {
    checkSuccess: (data) => !!data?.updateMerchant,
    successMessage: 'common.messages.updatedSuccessfully',
    onSuccess: () => refetch(),
  });

  const [verifyKYC] = useMutation(VERIFY_KYC, {
    onCompleted: () => {
      toast.success('KYC verified');
      setShowVerifyDialog(false);
      refetch();
    },
    onError: (err) => toast.error(err.message),
  });

  const [deregisterUser] = useMutation(DEREGISTER_MOBILE_USER, {
    onCompleted: () => {
      toast.success('User deregistered');
      refetch();
    },
    onError: (err) => toast.error(err.message),
  });

  const [removeMerchantAccount] = useMutation(REMOVE_MERCHANT_ACCOUNT, {
    onCompleted: () => {
      toast.success('Account removed');
      refetch();
    },
    onError: (err) => toast.error(err.message),
  });

  const [setPrimaryAccount] = useMutation(SET_PRIMARY_MERCHANT_ACCOUNT, {
    onCompleted: () => {
      toast.success('Primary account updated');
      refetch();
    },
    onError: (err) => toast.error(err.message),
  });

  const [pullAccounts, { loading: pullingAccounts }] = useMutation(PULL_MERCHANT_ACCOUNTS, {
    onCompleted: (data) => {
      toast.success(data.pullMerchantAccounts.message);
      refetch();
    },
    onError: (err) => toast.error(err.message),
  });

  const merchant = data?.merchant;

  const { data: mobileUsersData, loading: mobileUsersLoading } = useQuery(
    GET_MOBILE_USERS_BY_CUSTOMER_NUMBER,
    {
      variables: { customerNumber: merchant?.customerNumber || '' },
      skip: !merchant?.customerNumber,
    }
  );

  const customerUsers = mobileUsersData?.mobileUsers?.data ?? [];

  const handleToggleActive = async () => {
    await updateMerchant({
      variables: { id, input: { isActive: !merchant.isActive } },
    });
  };

  const userColumns: DataTableColumn<any>[] = [
    {
      id: 'username',
      header: 'Username',
      accessor: (row: any) => row.username || '—',
    },
    {
      id: 'phone',
      header: 'Phone',
      accessor: (row: any) => row.phoneNumber || '—',
    },
    {
      id: 'customerNumber',
      header: 'Customer Number',
      accessor: (row: any) => row.customerNumber || '—',
    },
    {
      id: 'status',
      header: COMMON_TABLE_HEADERS.status,
      accessor: (row: any) => (
        <StatusBadge status={row.isDeregistered ? 'inactive' : row.isActive ? 'success' : 'inactive'} />
      ),
      alignCenter: true,
    },
    {
      id: 'actions',
      header: COMMON_TABLE_HEADERS.actions,
      accessor: (row: any) => (
        <FdhActionButton
          variant="delete"
          size="sm"
          disabled={row.isDeregistered}
          onClick={() => deregisterUser({ variables: { userId: String(row.id) } })}
        >
          Deregister
        </FdhActionButton>
      ),
    },
  ];

  const accountColumns: DataTableColumn<MerchantAccount>[] = [
    {
      id: 'accountNumber',
      header: 'Account Number',
      accessor: (row) => row.accountNumber,
    },
    {
      id: 'accountName',
      header: 'Account Name',
      accessor: (row) => row.accountName || '—',
    },
    {
      id: 'accountType',
      header: 'Type',
      accessor: (row) => row.accountType || '—',
    },
    {
      id: 'primary',
      header: 'Primary',
      accessor: (row) => (
        <StatusBadge status={row.isPrimary ? 'success' : 'inactive'} label={row.isPrimary ? 'Primary' : '—'} />
      ),
      alignCenter: true,
    },
    {
      id: 'actions',
      header: COMMON_TABLE_HEADERS.actions,
      accessor: (row) => (
        <div className="flex justify-center gap-2">
          {!row.isPrimary && (
            <FdhActionButton variant="edit" size="sm" onClick={() => setPrimaryAccount({ variables: { id: row.id } })}>
              Set Primary
            </FdhActionButton>
          )}
          <FdhActionButton variant="delete" size="sm" onClick={() => removeMerchantAccount({ variables: { id: row.id } })}>
            Remove
          </FdhActionButton>
        </div>
      ),
    },
  ];

  if (loading) return <div className="p-6">Loading...</div>;
  if (error) return <div className="p-6 text-destructive">Error: {error.message}</div>;
  if (!merchant) return <div className="p-6">Merchant not found</div>;

  return (
    <div className="min-h-screen bg-background px-4 py-6">
      <div className="space-y-6 max-w-5xl">
        <div className="flex items-center gap-4">
          <Button variant="outline" size="sm" asChild>
            <Link href="/merchants">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back
            </Link>
          </Button>
          <div>
            <h1 className="text-3xl font-bold tracking-tight">{merchant.name}</h1>
            <p className="text-muted-foreground">
              Merchant detail · {merchant.isActive ? 'Active' : 'Inactive'}
            </p>
          </div>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
          <TabsList className="grid w-full grid-cols-5">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="accounts">Accounts ({merchant.accounts?.length || 0})</TabsTrigger>
            <TabsTrigger value="users">Users ({customerUsers.length || 0})</TabsTrigger>
            <TabsTrigger value="kyc">KYC</TabsTrigger>
            <TabsTrigger value="forms">Forms ({merchant.requiredForms?.length || 0})</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Overview</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label className="text-muted-foreground">Name</Label>
                    <p className="font-medium">{merchant.name}</p>
                  </div>
                  <div>
                    <Label className="text-muted-foreground">Payment Account</Label>
                    <p className="font-medium">{merchant.paymentAccountNumber || '—'}</p>
                  </div>
                </div>

                {merchant.description && (
                  <div>
                    <Label className="text-muted-foreground">Description</Label>
                    <p>{merchant.description}</p>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label className="text-muted-foreground">Customer Number</Label>
                    <p className="font-medium">{merchant.customerNumber || '—'}</p>
                  </div>
                  <div>
                    <Label className="text-muted-foreground">Default Account</Label>
                    <p className="font-medium">{merchant.paymentAccountNumber || '—'}</p>
                  </div>
                </div>

                <div className="flex items-center gap-3 pt-2">
                  <Switch
                    checked={merchant.isActive}
                    onCheckedChange={handleToggleActive}
                  />
                  <Label>Active</Label>
                </div>

                {merchant.isActive ? (
                  <div className="border rounded-lg p-6 bg-muted/50 text-center">
                    <p className="text-sm text-muted-foreground">
                      QR codes are managed per user account. View assigned users and their accounts to see QR codes.
                    </p>
                  </div>
                ) : (
                  <div className="border rounded-lg p-6 bg-muted/50 text-center">
                    <p className="text-muted-foreground">
                      Activate this merchant to enable QR payments.
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="accounts">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle>Merchant Accounts</CardTitle>
                {merchant.customerNumber && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => pullAccounts({ variables: { merchantId: id } })}
                    disabled={pullingAccounts}
                  >
                    {pullingAccounts ? 'Pulling...' : 'Pull from Core Banking'}
                  </Button>
                )}
              </CardHeader>
              <CardContent>
                <DataTable
                  data={merchant.accounts || []}
                  columns={accountColumns}
                  pageSize={10}
                  showRowNumbers
                />
                {(!merchant.accounts || merchant.accounts.length === 0) && (
                  <p className="text-muted-foreground text-sm mt-4">
                    No accounts configured. Set a customer number to pull accounts from core banking.
                  </p>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="users">
            <Card>
              <CardHeader>
                <CardTitle>Customer Users</CardTitle>
              </CardHeader>
              <CardContent>
                {merchant.customerNumber ? (
                  <DataTable
                    data={customerUsers}
                    columns={userColumns}
                    pageSize={10}
                    showRowNumbers
                  />
                ) : (
                  <p className="text-muted-foreground text-sm">
                    No customer number configured. Set a customer number to view associated users.
                  </p>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="kyc" className="space-y-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle>KYC Information</CardTitle>
                {merchant.kyc && !merchant.kyc.kycComplete && (
                  <FdhActionButton variant="approve" size="sm" onClick={() => setShowVerifyDialog(true)}>
                    <CheckCircle className="h-4 w-4 mr-2" />
                    Verify KYC
                  </FdhActionButton>
                )}
                {merchant.kyc?.kycComplete && (
                  <StatusBadge status="success" label="Verified" />
                )}
              </CardHeader>
              <CardContent className="space-y-4">
                {merchant.kyc ? (
                  <>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <Label className="text-muted-foreground">ID Number</Label>
                        <p className="font-medium">{merchant.kyc.idNumber || '—'}</p>
                      </div>
                      <div>
                        <Label className="text-muted-foreground">Date of Registration</Label>
                        <p className="font-medium">
                          {merchant.kyc.dateOfRegistration
                            ? new Date(merchant.kyc.dateOfRegistration).toLocaleDateString()
                            : '—'}
                        </p>
                      </div>
                    </div>

                    {merchant.kyc.idImage && (
                      <div>
                        <Label className="text-muted-foreground">ID Image</Label>
                        <div className="mt-2 border rounded-lg p-4 w-fit">
                          <ImageIcon className="h-8 w-8 text-muted-foreground" />
                        </div>
                      </div>
                    )}

                    {merchant.kyc.kycVerifiedAt && (
                      <div>
                        <Label className="text-muted-foreground">Verified At</Label>
                        <p>{new Date(merchant.kyc.kycVerifiedAt).toLocaleString()}</p>
                      </div>
                    )}

                    {merchant.kyc.formSubmissions && merchant.kyc.formSubmissions.length > 0 && (
                      <div>
                        <Label className="text-muted-foreground">Form Submissions</Label>
                        <div className="mt-2 space-y-2">
                          {merchant.kyc.formSubmissions.map((sub: any) => (
                            <div key={sub.id} className="border rounded p-3">
                              <p className="font-medium">{sub.formName}</p>
                              <p className="text-sm text-muted-foreground">
                                Submitted {new Date(sub.createdAt).toLocaleDateString()}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-muted-foreground">No KYC record found.</p>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="forms">
            <div className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>Global Requirements (All Merchants)</CardTitle>
                </CardHeader>
                <CardContent>
                  {merchant.globalRequirements && merchant.globalRequirements.length > 0 ? (
                    <div className="space-y-2">
                      {merchant.globalRequirements.map((req: any) => (
                        <div key={req.id} className="flex items-center justify-between border rounded p-3 bg-muted/30">
                          <div>
                            <p className="font-medium">{req.form?.name || 'Unknown Form'}</p>
                            <p className="text-sm text-muted-foreground">
                              Position: {req.position} · {req.isRequired ? 'Required' : 'Optional'}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-muted-foreground">No global requirements configured.</p>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Merchant-Specific Requirements</CardTitle>
                </CardHeader>
                <CardContent>
                  {merchant.requiredForms && merchant.requiredForms.length > 0 ? (
                    <div className="space-y-2">
                      {merchant.requiredForms.map((req: any) => (
                        <div key={req.id} className="flex items-center justify-between border rounded p-3">
                          <div>
                            <p className="font-medium">{req.form?.name || 'Unknown Form'}</p>
                            <p className="text-sm text-muted-foreground">Position: {req.position}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-muted-foreground">No merchant-specific forms configured.</p>
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </div>

      <AlertDialog open={showVerifyDialog} onOpenChange={setShowVerifyDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Verify Merchant KYC</AlertDialogTitle>
            <AlertDialogDescription>
              This will mark the merchant&apos;s KYC as verified. Are you sure?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => verifyKYC({ variables: { merchantId: id } })}>
              Verify
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
