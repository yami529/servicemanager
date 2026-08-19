import { notFound } from 'next/navigation';
import { TierForm } from '@/components/wallet-tiers/tier-form';
import { TierEditHeader } from '@/components/wallet-tiers/tier-edit-header';
import { updateWalletTier } from '@/lib/actions';
import { prisma } from '@/lib/db/prisma';

export default async function EditTierPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const tierId = parseInt(id);

  const tier = await prisma.walletTier.findUnique({
    where: { id: tierId },
    include: {
      extraRequirements: {
        orderBy: { position: 'asc' },
        include: { form: true }
      }
    }
  });

  if (!tier) {
    notFound();
  }

  const updateTierWithId = updateWalletTier.bind(null, tierId);

  return (
    <div className="min-h-screen bg-background px-4 py-6">
      <div className="space-y-6">
        <TierEditHeader />

        <TierForm
          action={updateTierWithId}
          isEdit
          initialData={{
            name: tier.name,
            position: tier.position,
            isDefault: tier.isDefault,
            allowSelfRegistration: tier.allowSelfRegistration,
            allowSelfUpgradeTo: tier.allowSelfUpgradeTo,
            minimumBalance: parseFloat(String(tier.minimumBalance ?? 0)),
            maximumBalance: parseFloat(String(tier.maximumBalance ?? 0)),
            minTransactionAmount: parseFloat(String(tier.minTransactionAmount ?? 0)),
            maxTransactionAmount: parseFloat(String(tier.maxTransactionAmount ?? 0)),
            dailyTransactionLimit: parseFloat(String(tier.dailyTransactionLimit ?? 0)),
            monthlyTransactionLimit: parseFloat(String(tier.monthlyTransactionLimit ?? 0)),
            extraRequirements: tier.extraRequirements.map((er) => ({
              id: er.id,
              formId: er.formId,
              position: er.position,
              formName: er.form?.name || 'Unknown Form',
            })),
          }}
        />
      </div>
    </div>
  );
}
