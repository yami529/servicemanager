'use client';

import { useState } from 'react';
import { useMutation } from '@apollo/client';
import { gql } from '@apollo/client';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { ArrowRight } from 'lucide-react';
import { formatCurrency } from '@/lib/services/wallet-tiers/validation';
import { useToast } from '@/hooks/use-toast';

const UPGRADE_USER_TIER = gql`
  mutation UpgradeWalletUserTier($mobileUserId: Int!, $newTierId: Int!) {
    upgradeWalletUserTier(mobileUserId: $mobileUserId, newTierId: $newTierId) {
      id
      walletTierId
      walletTier {
        id
        name
      }
    }
  }
`;

interface TierUpgradeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mobileUserId: number;
  currentTier: {
    id: number;
    name: string;
  } | null;
  targetTier: {
    id: number;
    name: string;
    minimumBalance: number;
    maximumBalance: number;
    maxTransactionAmount: number;
    dailyTransactionLimit: number;
    monthlyTransactionLimit: number;
  };
  onSuccess?: () => void;
}

export function TierUpgradeDialog({
  open,
  onOpenChange,
  mobileUserId,
  currentTier,
  targetTier,
  onSuccess,
}: TierUpgradeDialogProps) {
  const { toast } = useToast();
  const [upgrading, setUpgrading] = useState(false);

  const [upgradeTier] = useMutation(UPGRADE_USER_TIER);

  const handleUpgrade = async () => {
    setUpgrading(true);
    try {
      await upgradeTier({
        variables: {
          mobileUserId,
          newTierId: targetTier.id,
        },
      });

      toast({
        title: 'Success',
        description: `User assigned to ${targetTier.name} tier`,
      });

      onSuccess?.();
      onOpenChange(false);
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'Failed to assign tier',
        variant: 'destructive',
      });
    } finally {
      setUpgrading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Assign {targetTier.name} Tier</DialogTitle>
          <DialogDescription>
            Review the tier limits before assigning
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="max-h-[60vh]">
          <div className="space-y-6 pr-4">
            <div className="flex items-center justify-center gap-4">
              <div className="text-center">
                <Badge variant="outline" className="mb-2">
                  Current
                </Badge>
                <p className="text-lg font-semibold">
                  {currentTier?.name || 'No Tier'}
                </p>
              </div>
              <ArrowRight className="h-6 w-6 text-muted-foreground" />
              <div className="text-center">
                <Badge className="mb-2">New</Badge>
                <p className="text-lg font-semibold">{targetTier.name}</p>
              </div>
            </div>

            <Separator />

            <div className="rounded-lg border p-4 space-y-3">
              <h4 className="font-semibold text-sm">Tier Limits</h4>
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-muted-foreground">Max Balance</dt>
                  <dd className="font-medium">{formatCurrency(targetTier.maximumBalance)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Max Transaction</dt>
                  <dd className="font-medium">
                    {formatCurrency(targetTier.maxTransactionAmount)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Daily Limit</dt>
                  <dd className="font-medium">
                    {formatCurrency(targetTier.dailyTransactionLimit)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Monthly Limit</dt>
                  <dd className="font-medium">
                    {formatCurrency(targetTier.monthlyTransactionLimit)}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </ScrollArea>

        <DialogFooter>
          <Button variant="outline" className="text-muted-foreground" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleUpgrade} disabled={upgrading}>
            {upgrading ? 'Assigning...' : 'Confirm Assignment'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
