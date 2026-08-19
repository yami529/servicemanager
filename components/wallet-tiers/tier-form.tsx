'use client';

import { useActionState } from 'react';
import { useState, useEffect } from 'react';
import { useQuery, gql } from '@apollo/client';
import { Button } from '@/components/ui/button';
import { FdhActionButton } from '@/components/ui/fdh-action-button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { ArrowUp, ArrowDown, GripVertical } from 'lucide-react';
import type { TierFormState } from '@/lib/actions';
import { useI18n } from '@/components/providers/i18n-provider';

const GET_FORMS = gql`
  query GetForms {
    forms(isActive: true, limit: 100) {
      forms {
        id
        name
        category
      }
      total
    }
  }
`;

interface FormOption {
  id: string;
  name: string;
  category: string | null;
}

interface ExtraRequirement {
  id?: number;
  formId: string;
  position: number;
  formName?: string;
}

type TierFormProps = {
  action: (prevState: TierFormState, formData: FormData) => Promise<TierFormState>;
  initialData?: {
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
    extraRequirements?: ExtraRequirement[];
  };
  isEdit?: boolean;
};

export function TierForm({ action, initialData, isEdit }: TierFormProps) {
  const { translate } = useI18n();
  const [state, formAction, pending] = useActionState(action, {});
  const [selectedForms, setSelectedForms] = useState<ExtraRequirement[]>(
    initialData?.extraRequirements?.map((er) => ({
      formId: er.formId,
      position: er.position,
      formName: er.formName,
    })) || []
  );

  const { data: formsData } = useQuery(GET_FORMS);
  const forms: FormOption[] = formsData?.forms?.forms || [];

  const toggleForm = (formId: string, formName: string) => {
    setSelectedForms((prev) => {
      const exists = prev.find((f) => f.formId === formId);
      if (exists) {
        return prev.filter((f) => f.formId !== formId).map((f, i) => ({ ...f, position: i + 1 }));
      }
      return [...prev, { formId, position: prev.length + 1, formName }];
    });
  };

  const moveForm = (index: number, direction: 'up' | 'down') => {
    setSelectedForms((prev) => {
      const newArr = [...prev];
      const swapIndex = direction === 'up' ? index - 1 : index + 1;
      if (swapIndex < 0 || swapIndex >= newArr.length) return prev;
      [newArr[index], newArr[swapIndex]] = [newArr[swapIndex], newArr[index]];
      return newArr.map((f, i) => ({ ...f, position: i + 1 }));
    });
  };

  return (
    <form action={formAction} className="space-y-6">
      <input type="hidden" name="extraRequirementIds" value={JSON.stringify(selectedForms.map((f) => f.formId))} />

      {state.errors?._form && (
        <div className="bg-destructive/10 border border-destructive/20 text-destructive px-4 py-3 rounded">
          {state.errors._form.join(', ')}
        </div>
      )}

      {/* Basic Info */}
      <Card>
        <CardHeader>
          <CardTitle>{translate('wallet.tiers.form.basicInfo')}</CardTitle>
          <CardDescription>{translate('wallet.tiers.form.basicInfoDesc')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="name">{translate('common.table.columns.name')}</Label>
              <Input
                id="name"
                name="name"
                defaultValue={initialData?.name}
                placeholder="e.g., Silver"
                required
              />
              {state.errors?.name && (
                <p className="text-sm text-destructive">{state.errors.name.join(', ')}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="position">{translate('common.table.columns.order')}</Label>
              <Input
                id="position"
                name="position"
                type="number"
                defaultValue={initialData?.position || 1}
                required
              />
              <p className="text-sm text-muted-foreground">Hierarchy position (1, 2, 3...)</p>
              {state.errors?.position && (
                <p className="text-sm text-destructive">{state.errors.position.join(', ')}</p>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border p-4">
            <div className="space-y-0.5">
              <Label className="text-base">{translate('wallet.tiers.form.defaultTier')}</Label>
              <p className="text-sm text-muted-foreground">New users are assigned this tier automatically</p>
            </div>
            <Switch name="isDefault" defaultChecked={initialData?.isDefault} />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="flex items-center justify-between rounded-lg border p-4">
              <div className="space-y-0.5">
                <Label className="text-base">Allow Self Registration</Label>
                <p className="text-sm text-muted-foreground">Users can register into this tier directly</p>
              </div>
              <Switch name="allowSelfRegistration" defaultChecked={initialData?.allowSelfRegistration} />
            </div>

            <div className="flex items-center justify-between rounded-lg border p-4">
              <div className="space-y-0.5">
                <Label className="text-base">Allow Self Upgrade To</Label>
                <p className="text-sm text-muted-foreground">Users can upgrade to this tier on their own</p>
              </div>
              <Switch name="allowSelfUpgradeTo" defaultChecked={initialData?.allowSelfUpgradeTo} />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Balance Limits */}
      <Card>
        <CardHeader>
          <CardTitle>{translate('wallet.tiers.form.balanceLimits')}</CardTitle>
          <CardDescription>{translate('wallet.tiers.form.balanceLimitsDesc')}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="minimumBalance">{translate('common.table.columns.balance')} (min)</Label>
              <Input
                id="minimumBalance"
                name="minimumBalance"
                type="number"
                defaultValue={initialData?.minimumBalance || 0}
                required
              />
              {state.errors?.minimumBalance && (
                <p className="text-sm text-destructive">{state.errors.minimumBalance.join(', ')}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="maximumBalance">{translate('common.table.columns.balance')} (max)</Label>
              <Input
                id="maximumBalance"
                name="maximumBalance"
                type="number"
                defaultValue={initialData?.maximumBalance || 50000}
                required
              />
              {state.errors?.maximumBalance && (
                <p className="text-sm text-destructive">{state.errors.maximumBalance.join(', ')}</p>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Transaction Limits */}
      <Card>
        <CardHeader>
          <CardTitle>{translate('wallet.tiers.form.transactionLimits')}</CardTitle>
          <CardDescription>{translate('wallet.tiers.form.transactionLimitsDesc')}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="minTransactionAmount">{translate('common.table.columns.amount')} (min)</Label>
              <Input
                id="minTransactionAmount"
                name="minTransactionAmount"
                type="number"
                defaultValue={initialData?.minTransactionAmount || 100}
                required
              />
              {state.errors?.minTransactionAmount && (
                <p className="text-sm text-destructive">{state.errors.minTransactionAmount.join(', ')}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="maxTransactionAmount">{translate('common.table.columns.amount')} (max)</Label>
              <Input
                id="maxTransactionAmount"
                name="maxTransactionAmount"
                type="number"
                defaultValue={initialData?.maxTransactionAmount || 10000}
                required
              />
              {state.errors?.maxTransactionAmount && (
                <p className="text-sm text-destructive">{state.errors.maxTransactionAmount.join(', ')}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="dailyTransactionLimit">{translate('wallet.tiers.labels.daily')} (limit)</Label>
              <Input
                id="dailyTransactionLimit"
                name="dailyTransactionLimit"
                type="number"
                defaultValue={initialData?.dailyTransactionLimit || 20000}
                required
              />
              {state.errors?.dailyTransactionLimit && (
                <p className="text-sm text-destructive">{state.errors.dailyTransactionLimit.join(', ')}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="monthlyTransactionLimit">{translate('wallet.tiers.labels.monthly')} (limit)</Label>
              <Input
                id="monthlyTransactionLimit"
                name="monthlyTransactionLimit"
                type="number"
                defaultValue={initialData?.monthlyTransactionLimit || 100000}
                required
              />
              {state.errors?.monthlyTransactionLimit && (
                <p className="text-sm text-destructive">{state.errors.monthlyTransactionLimit.join(', ')}</p>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Extra Requirements (Forms) */}
      <Card>
        <CardHeader>
          <CardTitle>Extra Requirements</CardTitle>
          <CardDescription>Select forms that users must complete for this tier. Reorder them using the arrows.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Selected Forms */}
          {selectedForms.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-sm font-medium">Selected Forms ({selectedForms.length})</h4>
              <div className="space-y-2">
                {selectedForms.map((sf, index) => (
                  <div key={sf.formId} className="flex items-center gap-3 rounded-lg border p-3 bg-muted/30">
                    <span className="text-xs font-mono text-muted-foreground w-6">#{sf.position}</span>
                    <GripVertical className="h-4 w-4 text-muted-foreground" />
                    <span className="flex-1 text-sm font-medium">{sf.formName || sf.formId}</span>
                    <div className="flex gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground"
                        disabled={index === 0}
                        onClick={() => moveForm(index, 'up')}
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground"
                        disabled={index === selectedForms.length - 1}
                        onClick={() => moveForm(index, 'down')}
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Available Forms */}
          <div className="space-y-2">
            <h4 className="text-sm font-medium">Available Forms</h4>
            {forms.length === 0 ? (
              <p className="text-sm text-muted-foreground">No forms available. Create forms in System &gt; Forms.</p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {forms.map((form) => {
                  const isSelected = selectedForms.some((sf) => sf.formId === form.id);
                  return (
                    <div key={form.id} className="flex items-center space-x-3 rounded-lg border p-3">
                      <Checkbox
                        id={`form-${form.id}`}
                        checked={isSelected}
                        onCheckedChange={() => toggleForm(form.id, form.name)}
                      />
                      <label htmlFor={`form-${form.id}`} className="flex-1 cursor-pointer">
                        <span className="text-sm font-medium">{form.name}</span>
                        {form.category && (
                          <Badge variant="outline" className="ml-2 text-[10px]">{form.category}</Badge>
                        )}
                      </label>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Actions */}
      <div className="flex justify-end gap-4">
        <FdhActionButton variant="cancel" type="button" onClick={() => window.history.back()}>
          {translate('common.actions.cancel')}
        </FdhActionButton>
        <FdhActionButton variant="submit" type="submit" disabled={pending}>
          {pending ? translate('wallet.tiers.form.saving') : isEdit ? translate('wallet.tiers.updateTier') : translate('wallet.tiers.createTier')}
        </FdhActionButton>
      </div>
    </form>
  );
}
