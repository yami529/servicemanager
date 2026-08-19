'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Users, CreditCard, TrendingUp, Shield, FileText } from 'lucide-react';
import { formatCurrency, formatCompactNumber, getTierColor, getTierBadgeVariant } from '@/lib/services/wallet-tiers/validation';

interface TierCardProps {
  tier: {
    id: number;
    name: string;
    position: number;
    isDefault: boolean;
    allowSelfRegistration: boolean;
    allowSelfUpgradeTo: boolean;
    minimumBalance: number;
    maximumBalance: number;
    maxTransactionAmount: number;
    dailyTransactionLimit: number;
    monthlyTransactionLimit: number;
    walletUsersCount: number;
    extraRequirements?: Array<{ id: number; formId: string; position: number; form?: { name: string } | null }>;
  };
  variant?: 'default' | 'compact';
  showActions?: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
}

export function TierCard({
  tier,
  variant = 'default',
}: TierCardProps) {
  if (variant === 'compact') {
    return (
      <Card className="hover:shadow-md transition-shadow">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <CardTitle className="text-lg">{tier.name}</CardTitle>
                {tier.isDefault && <Badge variant="secondary">Default</Badge>}
              </div>
              <div className="flex gap-1 mt-1">
                {tier.allowSelfRegistration && <Badge variant="outline" className="text-[10px]">Self Reg</Badge>}
                {tier.allowSelfUpgradeTo && <Badge variant="outline" className="text-[10px]">Self Upgrade</Badge>}
              </div>
            </div>
            <Badge variant={getTierBadgeVariant(tier.position)}>#{tier.position}</Badge>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-muted-foreground">Max Balance</p>
              <p className="font-semibold">{formatCompactNumber(tier.maximumBalance)}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Daily Limit</p>
              <p className="font-semibold">{formatCompactNumber(tier.dailyTransactionLimit)}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Users</p>
              <p className="font-semibold">{tier.walletUsersCount}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Forms</p>
              <p className="font-semibold">{tier.extraRequirements?.length || 0}</p>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <CardTitle>{tier.name}</CardTitle>
              {tier.isDefault && <Badge variant="secondary">Default</Badge>}
              <Badge variant={getTierBadgeVariant(tier.position)}>Position {tier.position}</Badge>
            </div>
            <div className="flex gap-2 mt-1">
              {tier.allowSelfRegistration && <Badge variant="outline" className="text-xs">Self Registration</Badge>}
              {tier.allowSelfUpgradeTo && <Badge variant="outline" className="text-xs">Self Upgrade</Badge>}
            </div>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-primary/10">
              <Users className="h-4 w-4 text-primary" />
            </div>
            <div>
              <p className="text-2xl font-bold">{tier.walletUsersCount}</p>
              <p className="text-xs text-muted-foreground">Users</p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-blue-500/10">
              <CreditCard className="h-4 w-4 text-blue-500" />
            </div>
            <div>
              <p className="text-2xl font-bold">{formatCompactNumber(tier.maximumBalance)}</p>
              <p className="text-xs text-muted-foreground">Max Balance</p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-green-500/10">
              <TrendingUp className="h-4 w-4 text-green-500" />
            </div>
            <div>
              <p className="text-2xl font-bold">
                {formatCompactNumber(tier.dailyTransactionLimit)}
              </p>
              <p className="text-xs text-muted-foreground">Daily Limit</p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-purple-500/10">
              <FileText className="h-4 w-4 text-purple-500" />
            </div>
            <div>
              <p className="text-2xl font-bold">{tier.extraRequirements?.length || 0}</p>
              <p className="text-xs text-muted-foreground">Required Forms</p>
            </div>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <div>
            <h4 className="text-sm font-medium mb-2">Balance Range</h4>
            <div className="space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Min:</span>
                <span className="font-medium">{formatCurrency(tier.minimumBalance)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Max:</span>
                <span className="font-medium">{formatCurrency(tier.maximumBalance)}</span>
              </div>
            </div>
          </div>

          <div>
            <h4 className="text-sm font-medium mb-2">Transaction Limits</h4>
            <div className="space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Max/Txn:</span>
                <span className="font-medium">{formatCurrency(tier.maxTransactionAmount)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Daily:</span>
                <span className="font-medium">
                  {formatCurrency(tier.dailyTransactionLimit)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Monthly:</span>
                <span className="font-medium">
                  {formatCurrency(tier.monthlyTransactionLimit)}
                </span>
              </div>
            </div>
          </div>

          <div>
            <h4 className="text-sm font-medium mb-2">Settings</h4>
            <div className="space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Default:</span>
                <span className="font-medium">{tier.isDefault ? 'Yes' : 'No'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Self Reg:</span>
                <span className="font-medium">{tier.allowSelfRegistration ? 'Yes' : 'No'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Self Upgrade:</span>
                <span className="font-medium">{tier.allowSelfUpgradeTo ? 'Yes' : 'No'}</span>
              </div>
            </div>
          </div>
        </div>

        {tier.extraRequirements && tier.extraRequirements.length > 0 && (
          <div>
            <h4 className="text-sm font-medium mb-2">Required Forms</h4>
            <div className="flex flex-wrap gap-2">
              {tier.extraRequirements.map((er) => (
                <Badge key={er.id} variant="outline">
                  #{er.position} {er.form?.name || er.formId}
                </Badge>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
