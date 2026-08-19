'use client';

import { useState } from 'react';
import { useQuery, useMutation, gql } from '@apollo/client';
import { toast } from 'sonner';
import { ArrowLeft, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { RowActionsMenu } from "@/components/ui/row-actions-menu";
import { DataTable, type DataTableColumn, COMMON_TABLE_HEADERS } from '@/components/data-table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const GET_GLOBAL_REQUIREMENTS = gql`
  query GetMerchantGlobalRequirements {
    merchantGlobalRequirements {
      id
      formId
      position
      isRequired
      form {
        id
        name
        category
      }
    }
  }
`;

const GET_FORMS = gql`
  query GetForms($isActive: Boolean) {
    forms(isActive: $isActive, limit: 1000) {
      forms {
        id
        name
        category
      }
      total
    }
  }
`;

const ADD_GLOBAL_REQUIREMENT = gql`
  mutation AddMerchantGlobalRequirement($formId: ID!, $position: Int!, $isRequired: Boolean) {
    addMerchantGlobalRequirement(formId: $formId, position: $position, isRequired: $isRequired) {
      id
      formId
      position
      isRequired
      form {
        id
        name
      }
    }
  }
`;

const REMOVE_GLOBAL_REQUIREMENT = gql`
  mutation RemoveMerchantGlobalRequirement($id: Int!) {
    removeMerchantGlobalRequirement(id: $id)
  }
`;

interface MerchantGlobalRequirement {
  id: number;
  formId: string;
  position: number;
  isRequired: boolean;
  form: {
    id: string;
    name: string;
    category: string | null;
  } | null;
}

interface Form {
  id: string;
  name: string;
  category: string | null;
}

export default function MerchantRequirementsPage() {
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [selectedFormId, setSelectedFormId] = useState('');

  const { data, loading, error, refetch } = useQuery(GET_GLOBAL_REQUIREMENTS);
  const { data: formsData, loading: formsLoading } = useQuery(GET_FORMS, {
    variables: { isActive: true },
  });

  const [addRequirement] = useMutation(ADD_GLOBAL_REQUIREMENT, {
    onCompleted: () => {
      toast.success('Global requirement added');
      setShowAddDialog(false);
      setSelectedFormId('');
      refetch();
    },
    onError: (err) => toast.error(err.message),
  });

  const [removeRequirement] = useMutation(REMOVE_GLOBAL_REQUIREMENT, {
    onCompleted: () => {
      toast.success('Global requirement removed');
      refetch();
    },
    onError: (err) => toast.error(err.message),
  });

  const requirements: MerchantGlobalRequirement[] = data?.merchantGlobalRequirements || [];
  const availableForms: Form[] = formsData?.forms.forms || [];

  const assignedFormIds = new Set(requirements.map((r) => r.formId));
  const unassignedForms = availableForms.filter((f) => !assignedFormIds.has(f.id));

  const handleAdd = async () => {
    if (!selectedFormId) return;
    await addRequirement({
      variables: {
        formId: selectedFormId,
        position: requirements.length + 1,
        isRequired: true,
      },
    });
  };

  const columns: DataTableColumn<MerchantGlobalRequirement>[] = [
    {
      id: 'position',
      header: '#',
      accessor: (row) => <span className="text-muted-foreground">{row.position}</span>,
      alignCenter: true,
    },
    {
      id: 'name',
      header: 'Form Name',
      accessor: (row) => <span className="font-medium">{row.form?.name || 'Unknown Form'}</span>,
    },
    {
      id: 'category',
      header: 'Category',
      accessor: (row) => row.form?.category || '—',
    },
    {
      id: 'required',
      header: 'Required',
      accessor: (row) => (row.isRequired ? 'Yes' : 'No'),
      alignCenter: true,
    },
    {
      id: 'actions',
      header: COMMON_TABLE_HEADERS.actions,
      accessor: (row) => (
        <RowActionsMenu actions={[
          { label: "Delete", icon: <Trash2 className="h-4 w-4" />, onClick: () => removeRequirement({ variables: { id: row.id } }) },
        ]} />
      ),
    },
  ];

  return (
    <div className="min-h-screen bg-background px-4 py-6">
      <div className="space-y-6 max-w-4xl">
        <div className="flex items-center gap-4">
          <Button variant="outline" size="sm" asChild>
            <Link href="/system/forms">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back
            </Link>
          </Button>
          <div>
            <h1 className="text-3xl font-bold tracking-tight">KYC Requirements</h1>
            <p className="text-muted-foreground">
              Forms that all merchants must complete as part of KYC
            </p>
          </div>
        </div>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Global Requirements</CardTitle>
            <Button size="sm" onClick={() => setShowAddDialog(true)}>
              Add Requirement
            </Button>
          </CardHeader>
          <CardContent>
            {loading ? (
              <p className="text-muted-foreground">Loading...</p>
            ) : error ? (
              <p className="text-destructive">Error: {error.message}</p>
            ) : (
              <DataTable
                data={requirements}
                columns={columns}
                pageSize={20}
                showRowNumbers={false}
              />
            )}
            {requirements.length === 0 && (
              <p className="text-muted-foreground text-sm mt-4">
                No global requirements configured. All merchants will only need to complete
                per-merchant assigned forms.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Global Requirement</DialogTitle>
            <DialogDescription>
              Select a form that all merchants must complete as part of KYC.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <Select value={selectedFormId} onValueChange={setSelectedFormId}>
              <SelectTrigger>
                <SelectValue placeholder="Select a form" />
              </SelectTrigger>
              <SelectContent>
                {unassignedForms.map((form) => (
                  <SelectItem key={form.id} value={form.id}>
                    {form.name}
                  </SelectItem>
                ))}
                {unassignedForms.length === 0 && (
                  <SelectItem value="" disabled>
                    No available forms
                  </SelectItem>
                )}
              </SelectContent>
            </Select>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddDialog(false)}>
              Cancel
            </Button>
            <Button onClick={handleAdd} disabled={!selectedFormId}>
              Add Requirement
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
