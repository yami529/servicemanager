'use client';

import { useState } from 'react';
import { useQuery, useMutation, gql } from '@apollo/client';
import { Plus, Edit, Trash2, GripVertical } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FdhActionButton } from '@/components/ui/fdh-action-button';
import { TablePageCard } from '@/components/ui/table-page-card';
import { Badge } from '@/components/ui/badge';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'sonner';
import { useI18n } from '@/components/providers/i18n-provider';
import { usePermissions } from '@/lib/hooks/use-permissions';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { formatCurrency, getTierBadgeVariant } from '@/lib/services/wallet-tiers/validation';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

const GET_WALLET_TIERS = gql`
  query GetWalletTiers {
    walletTiers {
      id
      name
      position
      isDefault
      allowSelfRegistration
      allowSelfUpgradeTo
      minimumBalance
      maximumBalance
      minTransactionAmount
      maxTransactionAmount
      dailyTransactionLimit
      monthlyTransactionLimit
      walletUsersCount
      extraRequirements {
        id
        formId
        position
        form {
          id
          name
        }
      }
      createdAt
      updatedAt
    }
  }
`;

const DELETE_WALLET_TIER = gql`
  mutation DeleteWalletTier($id: Int!) {
    deleteWalletTier(id: $id)
  }
`;

const REORDER_WALLET_TIERS = gql`
  mutation ReorderWalletTiers($positions: [TierPositionInput!]!) {
    reorderWalletTiers(positions: $positions) {
      id
      position
    }
  }
`;

interface WalletTier {
  id: number;
  name: string;
  position: number;
  isDefault: boolean;
  allowSelfRegistration: boolean;
  allowSelfUpgradeTo: boolean;
  minimumBalance: number;
  maximumBalance: number;
  minTransactionAmount: number;
  maxTransactionAmount: number;
  dailyTransactionLimit: number;
  monthlyTransactionLimit: number;
  walletUsersCount: number;
  extraRequirements: Array<{ id: number; formId: string; position: number; form: { id: string; name: string } | null }>;
  createdAt: string;
  updatedAt: string;
}

function SortableTierRow({
  tier,
  onEdit,
  onDelete,
  canEdit,
  canDelete,
}: {
  tier: WalletTier;
  onEdit: (id: number) => void;
  onDelete: (id: number) => void;
  canEdit: boolean;
  canDelete: boolean;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: tier.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="flex items-center gap-3 rounded-lg border bg-card p-4 hover:shadow-sm transition-shadow"
    >
      <div
        className="cursor-grab active:cursor-grabbing text-muted-foreground"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="h-5 w-5" />
      </div>

      <Badge variant={getTierBadgeVariant(tier.position)} className="shrink-0 w-8 justify-center">
        {tier.position}
      </Badge>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-medium">{tier.name}</span>
          {tier.isDefault && <Badge variant="secondary" className="text-xs">Default</Badge>}
          {tier.allowSelfRegistration && <Badge variant="outline" className="text-[10px]">Self Reg</Badge>}
          {tier.allowSelfUpgradeTo && <Badge variant="outline" className="text-[10px]">Self Upgrade</Badge>}
        </div>
        <div className="mt-1 flex gap-4 text-xs text-muted-foreground">
          <span>Balance: {formatCurrency(tier.minimumBalance)} - {formatCurrency(tier.maximumBalance)}</span>
          <span>Max/Txn: {formatCurrency(tier.maxTransactionAmount)}</span>
          <span>Daily: {formatCurrency(tier.dailyTransactionLimit)}</span>
          <span>Monthly: {formatCurrency(tier.monthlyTransactionLimit)}</span>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <div className="text-right text-xs text-muted-foreground">
          <div>{tier.walletUsersCount} users</div>
          <div>{tier.extraRequirements.length} forms</div>
        </div>

        <div className="flex gap-2">
          {canEdit && (
            <FdhActionButton
              variant="edit"
              size="sm"
              onClick={() => onEdit(tier.id)}
            >
              Edit
            </FdhActionButton>
          )}
          {canDelete && !tier.isDefault && tier.walletUsersCount === 0 && (
            <FdhActionButton
              variant="delete"
              size="sm"
              onClick={() => onDelete(tier.id)}
            >
              Delete
            </FdhActionButton>
          )}
        </div>
      </div>
    </div>
  );
}

export default function WalletTiersPage() {
  const router = useRouter();
  const { translate } = useI18n();
  const { hasPermission } = usePermissions();
  const [deleteId, setDeleteId] = useState<number | null>(null);
  
  const { data, loading, error, refetch } = useQuery(GET_WALLET_TIERS);
  const [deleteTier] = useMutation(DELETE_WALLET_TIER);
  const [reorderTiers] = useMutation(REORDER_WALLET_TIERS);

  const tiers: WalletTier[] = data?.walletTiers || [];

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDelete = async () => {
    if (!deleteId) return;

    try {
      await deleteTier({ variables: { id: deleteId } });
      toast.success(translate('wallet.tiers.messages.deleteSuccess'));
      refetch();
    } catch (error: any) {
      toast.error(error.message || translate('wallet.tiers.messages.deleteFailed'));
    } finally {
      setDeleteId(null);
    }
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = tiers.findIndex((t) => t.id === active.id);
    const newIndex = tiers.findIndex((t) => t.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    const reordered = arrayMove(tiers, oldIndex, newIndex);
    const positions = reordered.map((tier, i) => ({
      id: tier.id,
      position: i + 1,
    }));

    try {
      await reorderTiers({ variables: { positions } });
      toast.success('Tier order updated');
      refetch();
    } catch (error: any) {
      toast.error(error.message || 'Failed to reorder tiers');
    }
  };

  return (
    <>
      <TablePageCard
        title={
          <div>
            <span>{translate('wallet.tiers.title')}</span>
            <p className="mt-1 text-sm text-muted-foreground font-normal">
              {translate('wallet.tiers.subtitle')}
              {tiers.length > 0 && ` (${tiers.length} total)`}
            </p>
          </div>
        }
        controls={
          <>
            <Button variant="outline" size="sm" className="text-muted-foreground" onClick={() => refetch()}>
              {translate('common.actions.refresh')}
            </Button>
            {hasPermission("wallet", "create") && (
              <FdhActionButton variant="create" size="sm" asChild>
                <Link href='/wallet/tiers/new'>
                  {translate('wallet.tiers.createTier')}
                </Link>
              </FdhActionButton>
            )}
          </>
        }
        error={error?.message}
      >
        {tiers.length === 0 ? (
          <p className="text-center py-8 text-sm text-muted-foreground">
            {translate('wallet.tiers.noTiers')}
          </p>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={tiers.map((t) => t.id)}
              strategy={verticalListSortingStrategy}
            >
              <div className="space-y-3">
                {tiers.map((tier) => (
                  <SortableTierRow
                    key={tier.id}
                    tier={tier}
                    onEdit={(id) => router.push(`/wallet/tiers/${id}`)}
                    onDelete={(id) => setDeleteId(id)}
                    canEdit={hasPermission("wallet", "update")}
                    canDelete={hasPermission("wallet", "delete")}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </TablePageCard>

      <AlertDialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{translate('wallet.tiers.deleteConfirmTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {translate('wallet.tiers.deleteConfirmBody')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{translate('common.actions.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground">
              {translate('common.actions.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
