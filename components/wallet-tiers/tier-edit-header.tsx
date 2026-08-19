'use client';

import { ArrowLeft } from 'lucide-react';
import { FdhActionButton } from '@/components/ui/fdh-action-button';
import { useI18n } from '@/components/providers/i18n-provider';

export function TierEditHeader() {
  const { translate } = useI18n();

  return (
    <div className="flex items-center gap-4">
      <FdhActionButton variant="back" size="sm" asChild>
        <a href="/wallet/tiers">
          <ArrowLeft className="h-4 w-4 mr-2" />
          {translate('common.actions.back')}
        </a>
      </FdhActionButton>
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{translate('wallet.tiers.editTier')}</h1>
        <p className="text-muted-foreground">{translate('wallet.tiers.subtitle')}</p>
      </div>
    </div>
  );
}
