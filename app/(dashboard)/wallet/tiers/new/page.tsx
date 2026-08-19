'use client';

import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { TierForm } from '@/components/wallet-tiers/tier-form';
import { createWalletTier } from '@/lib/actions';
import { useI18n } from '@/components/providers/i18n-provider';

export default function NewTierPage() {
  const { translate } = useI18n();

  return (
    <div className="min-h-screen bg-background px-4 py-6">
      <div className="space-y-6">
        <div className="flex items-center gap-4">
          <Button variant="outline" size="sm" className="text-muted-foreground hover:text-foreground" asChild>
            <a href="/wallet/tiers">
              <ArrowLeft className="h-4 w-4 mr-2" />
              {translate('common.actions.back')}
            </a>
          </Button>
          <div>
            <h1 className="text-3xl font-bold tracking-tight">{translate('wallet.tiers.createTier')}</h1>
            <p className="text-muted-foreground">{translate('wallet.tiers.subtitle')}</p>
          </div>
        </div>

        <TierForm action={createWalletTier} />
      </div>
    </div>
  );
}
