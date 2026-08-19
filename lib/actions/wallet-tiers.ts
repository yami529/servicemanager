'use server';

import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/db/prisma';

const tierSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  position: z.coerce.number().min(1, 'Position must be at least 1'),
  isDefault: z.coerce.boolean().default(false),
  allowSelfRegistration: z.coerce.boolean().default(false),
  allowSelfUpgradeTo: z.coerce.boolean().default(false),
  minimumBalance: z.coerce.number().min(0),
  maximumBalance: z.coerce.number().min(0),
  minTransactionAmount: z.coerce.number().min(0),
  maxTransactionAmount: z.coerce.number().min(0),
  dailyTransactionLimit: z.coerce.number().min(0),
  monthlyTransactionLimit: z.coerce.number().min(0),
  extraRequirementIds: z.string().optional(),
});

export type TierFormState = {
  errors?: {
    name?: string[];
    position?: string[];
    minimumBalance?: string[];
    maximumBalance?: string[];
    minTransactionAmount?: string[];
    maxTransactionAmount?: string[];
    dailyTransactionLimit?: string[];
    monthlyTransactionLimit?: string[];
    _form?: string[];
  };
  success?: boolean;
};

function parseExtraRequirementIds(value: string | undefined): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((id: any) => typeof id === 'string' && id.length > 0) : [];
  } catch {
    return [];
  }
}

export async function createWalletTier(
  prevState: TierFormState,
  formData: FormData
): Promise<TierFormState> {
  const validatedFields = tierSchema.safeParse({
    name: formData.get('name'),
    position: formData.get('position'),
    isDefault: formData.get('isDefault') === 'on',
    allowSelfRegistration: formData.get('allowSelfRegistration') === 'on',
    allowSelfUpgradeTo: formData.get('allowSelfUpgradeTo') === 'on',
    minimumBalance: formData.get('minimumBalance'),
    maximumBalance: formData.get('maximumBalance'),
    minTransactionAmount: formData.get('minTransactionAmount'),
    maxTransactionAmount: formData.get('maxTransactionAmount'),
    dailyTransactionLimit: formData.get('dailyTransactionLimit'),
    monthlyTransactionLimit: formData.get('monthlyTransactionLimit'),
    extraRequirementIds: formData.get('extraRequirementIds') || undefined,
  });

  if (!validatedFields.success) {
    return {
      errors: validatedFields.error.flatten().fieldErrors,
    };
  }

  const data = validatedFields.data;
  const extraRequirementIds = parseExtraRequirementIds(data.extraRequirementIds);
  
  try {
    await prisma.walletTier.create({
      data: {
        name: data.name,
        position: data.position,
        isDefault: data.isDefault,
        allowSelfRegistration: data.allowSelfRegistration,
        allowSelfUpgradeTo: data.allowSelfUpgradeTo,
        minimumBalance: data.minimumBalance.toString(),
        maximumBalance: data.maximumBalance.toString(),
        minTransactionAmount: data.minTransactionAmount.toString(),
        maxTransactionAmount: data.maxTransactionAmount.toString(),
        dailyTransactionLimit: data.dailyTransactionLimit.toString(),
        monthlyTransactionLimit: data.monthlyTransactionLimit.toString(),
        extraRequirements: extraRequirementIds.length > 0
          ? {
              create: extraRequirementIds.map((formId, index) => ({
                formId,
                position: index + 1,
              })),
            }
          : undefined,
      },
    });

    revalidatePath('/wallet/tiers');
  } catch (error) {
    return {
      errors: {
        _form: ['Failed to create tier. Please try again.'],
      },
    };
  }

  redirect('/wallet/tiers');
}

export async function updateWalletTier(
  id: number,
  prevState: TierFormState,
  formData: FormData
): Promise<TierFormState> {
  const validatedFields = tierSchema.safeParse({
    name: formData.get('name'),
    position: formData.get('position'),
    isDefault: formData.get('isDefault') === 'on',
    allowSelfRegistration: formData.get('allowSelfRegistration') === 'on',
    allowSelfUpgradeTo: formData.get('allowSelfUpgradeTo') === 'on',
    minimumBalance: formData.get('minimumBalance'),
    maximumBalance: formData.get('maximumBalance'),
    minTransactionAmount: formData.get('minTransactionAmount'),
    maxTransactionAmount: formData.get('maxTransactionAmount'),
    dailyTransactionLimit: formData.get('dailyTransactionLimit'),
    monthlyTransactionLimit: formData.get('monthlyTransactionLimit'),
    extraRequirementIds: formData.get('extraRequirementIds') || undefined,
  });

  if (!validatedFields.success) {
    return {
      errors: validatedFields.error.flatten().fieldErrors,
    };
  }

  const data = validatedFields.data;
  const extraRequirementIds = parseExtraRequirementIds(data.extraRequirementIds);
  
  try {
    await prisma.walletTierExtraRequirement.deleteMany({
      where: { walletTierId: id }
    });

    await prisma.walletTier.update({
      where: { id },
      data: {
        name: data.name,
        position: data.position,
        isDefault: data.isDefault,
        allowSelfRegistration: data.allowSelfRegistration,
        allowSelfUpgradeTo: data.allowSelfUpgradeTo,
        minimumBalance: data.minimumBalance.toString(),
        maximumBalance: data.maximumBalance.toString(),
        minTransactionAmount: data.minTransactionAmount.toString(),
        maxTransactionAmount: data.maxTransactionAmount.toString(),
        dailyTransactionLimit: data.dailyTransactionLimit.toString(),
        monthlyTransactionLimit: data.monthlyTransactionLimit.toString(),
        extraRequirements: extraRequirementIds.length > 0
          ? {
              create: extraRequirementIds.map((formId, index) => ({
                formId,
                position: index + 1,
              })),
            }
          : undefined,
      },
    });

    revalidatePath('/wallet/tiers');
    revalidatePath(`/wallet/tiers/${id}`);
  } catch (error) {
    return {
      errors: {
        _form: ['Failed to update tier. Please try again.'],
      },
    };
  }

  redirect('/wallet/tiers');
}
