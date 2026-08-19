"use client";
export const dynamic = "force-dynamic";

import { useQuery, gql } from "@apollo/client";
import { useState, useMemo } from "react";
import { useI18n } from "@/components/providers/i18n-provider";
import { TablePageCard } from "@/components/ui/table-page-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApprovalMutation } from "@/hooks/use-approval-mutation";


const GET_TRANSACTION_TYPE_LIMITS = gql`
  query GetTransactionTypeLimits {
    transactionTypeLimits {
      id
      categoryId
      transactionType
      maxTransactionAmount
      dailyLimit
      weeklyLimit
      monthlyLimit
    }
  }
`;

const UPDATE_TRANSACTION_TYPE_LIMITS = gql`
  mutation UpdateTransactionTypeLimits($input: UpdateTransactionTypeLimitsInput!) {
    updateTransactionTypeLimits(input: $input) {
      success
      limits {
        id
        categoryId
        transactionType
        maxTransactionAmount
        dailyLimit
        weeklyLimit
        monthlyLimit
      }
    }
  }
`;

const LIMIT_TRANSACTION_TYPES = ["FDH_BANK", "EXTERNAL_BANK", "FDH_WALLET", "EXTERNAL_WALLET", "SELF", "BILLERS"] as const;
const LIMIT_FIELDS = ["maxTransactionAmount", "dailyLimit", "weeklyLimit", "monthlyLimit"] as const;

interface TransactionTypeLimitRow {
  id: string;
  categoryId: string;
  transactionType: string;
  maxTransactionAmount: number;
  dailyLimit: number;
  weeklyLimit: number;
  monthlyLimit: number;
}

export default function TransactionTypeLimitsPage() {
  const { translate } = useI18n();
  const { data, loading, error, refetch } = useQuery(GET_TRANSACTION_TYPE_LIMITS);
  const [edits, setEdits] = useState<Record<string, Partial<TransactionTypeLimitRow>>>({});

  const [updateLimits, { loading: saving }] = useApprovalMutation(UPDATE_TRANSACTION_TYPE_LIMITS, {
    checkSuccess: (d) => !!d?.updateTransactionTypeLimits?.success,
    successMessage: "common.messages.updatedSuccessfully",
    onSuccess: () => {
      setEdits({});
      refetch();
    },
    onApprovalRequired: () => {
      setEdits({});
    },
  });

  const rows: TransactionTypeLimitRow[] = data?.transactionTypeLimits ?? [];

  const categories = useMemo(() => {
    const seen = new Set<string>();
    return rows.filter((r) => {
      if (seen.has(r.categoryId)) return false;
      seen.add(r.categoryId);
      return true;
    }).map((r) => r.categoryId);
  }, [rows]);

  const rowFor = (categoryId: string, transactionType: string) =>
    rows.find((r) => r.categoryId === categoryId && r.transactionType === transactionType);

  const editKey = (categoryId: string, transactionType: string, field: string) => `${categoryId}:${transactionType}:${field}`;

  const handleFieldChange = (categoryId: string, transactionType: string, field: string, value: string) => {
    setEdits((prev) => ({
      ...prev,
      [editKey(categoryId, transactionType, field)]: {
        ...prev[editKey(categoryId, transactionType, field)],
        [field]: parseFloat(value) || 0,
      },
    }));
  };

  const getValue = (categoryId: string, transactionType: string, field: keyof TransactionTypeLimitRow) => {
    const key = editKey(categoryId, transactionType, field as string);
    if (edits[key] && field in edits[key]!) {
      return (edits[key] as any)[field];
    }
    const row = rowFor(categoryId, transactionType);
    return row ? row[field] : 0;
  };

  const handleSave = () => {
    const changedPairs = new Set<string>();
    Object.keys(edits).forEach((key) => {
      const [categoryId, transactionType] = key.split(":");
      changedPairs.add(`${categoryId}:${transactionType}`);
    });

    const entries = Array.from(changedPairs).map((pair) => {
      const [categoryId, transactionType] = pair.split(":");
      return {
        categoryId,
        transactionType,
        maxTransactionAmount: getValue(categoryId, transactionType, "maxTransactionAmount"),
        dailyLimit: getValue(categoryId, transactionType, "dailyLimit"),
        weeklyLimit: getValue(categoryId, transactionType, "weeklyLimit"),
        monthlyLimit: getValue(categoryId, transactionType, "monthlyLimit"),
      };
    });

    updateLimits({ variables: { input: { entries } } });
  };

  return (
    <TablePageCard
      title={
        <div>
          <div>{translate("transactionTypeLimits.title")}</div>
          <p className="mt-1 text-sm text-muted-foreground font-normal">
            {translate("transactionTypeLimits.subtitle")}
          </p>
        </div>
      }
      controls={
        <>
          <Button variant="outline" size="sm" onClick={() => refetch()}>Refresh</Button>
          <Button size="sm" onClick={handleSave} disabled={saving || Object.keys(edits).length === 0}>
            {saving ? "Saving..." : "Save changes"}
          </Button>
        </>
      }
      error={error?.message}
    >
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr>
              <th rowSpan={2} className="border p-2 text-left align-bottom">Category</th>
              {LIMIT_TRANSACTION_TYPES.map((type) => (
                <th key={type} colSpan={LIMIT_FIELDS.length} className="border p-2 text-center">{type}</th>
              ))}
            </tr>
            <tr>
              {LIMIT_TRANSACTION_TYPES.map((type) =>
                LIMIT_FIELDS.map((field) => (
                  <th key={`${type}-${field}`} className="border p-1 text-center font-normal text-xs">
                    {field}
                  </th>
                ))
              )}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={1 + LIMIT_TRANSACTION_TYPES.length * LIMIT_FIELDS.length} className="p-4 text-center">Loading...</td></tr>
            ) : (
              categories.map((categoryId) => (
                <tr key={categoryId}>
                  <td className="border p-2 font-medium">{categoryId}</td>
                  {LIMIT_TRANSACTION_TYPES.map((type) =>
                    LIMIT_FIELDS.map((field) => (
                      <td key={`${categoryId}-${type}-${field}`} className="border p-1">
                        <Input
                          type="number"
                          className="w-24 text-right"
                          value={getValue(categoryId, type, field as keyof TransactionTypeLimitRow)}
                          onChange={(e) => handleFieldChange(categoryId, type, field, e.target.value)}
                        />
                      </td>
                    ))
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </TablePageCard>
  );
}
