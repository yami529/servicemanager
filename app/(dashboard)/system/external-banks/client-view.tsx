"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RowActionsMenu } from "@/components/ui/row-actions-menu";
import { Button } from "@/components/ui/button";
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";
import { COMMON_TABLE_HEADERS, DataTable, type DataTableColumn } from "@/components/data-table";
import { Plus } from "lucide-react";

import { ExternalBank } from "@prisma/client";
import { ExternalBankDialog } from "./external-bank-dialog";

interface ExternalBanksClientViewProps {
    banks: ExternalBank[];
}

export function ExternalBanksClientView({
    banks,
}: ExternalBanksClientViewProps) {
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [dialogMode, setDialogMode] = useState<"create" | "edit">("create");
    const [selectedBank, setSelectedBank] = useState<ExternalBank | null>(null);

    const openCreate = () => {
        setSelectedBank(null);
        setDialogMode("create");
        setIsDialogOpen(true);
    };

    const openEdit = (bank: ExternalBank) => {
        setSelectedBank(bank);
        setDialogMode("edit");
        setIsDialogOpen(true);
    };

    const columns: DataTableColumn<ExternalBank>[] = [
        {
            id: "name",
            header: COMMON_TABLE_HEADERS.name,
            accessor: (row) => row.name,
            sortKey: "name",
        },
        {
            id: "type",
            header: COMMON_TABLE_HEADERS.type,
            accessor: (row) => row.type === "WALLET" ? "WALLET" : "Bank",
            sortKey: "type",
        },
        {
            id: "code",
            header: "Code",
            accessor: (row) => row.code,
            sortKey: "code",
        },
        {
            id: "externalRef",
            header: COMMON_TABLE_HEADERS.externalRef,
            accessor: (row) => row.institutionCode || "-",
            sortKey: "institutionCode",
        },
        {
            id: "actions",
            header: COMMON_TABLE_HEADERS.actions,
            accessor: (row) => {
                const router = useRouter();
                return (
                    <RowActionsMenu actions={[
                        { label: "Details", onClick: () => router.push(`/system/external-banks/${row.id}`) },
                        { label: "Edit", onClick: () => openEdit(row) },
                    ]} />
                );
            },
        },
    ];

    return (
        <div className="container mx-auto py-10 space-y-6">
            <div className="flex items-center justify-between">
                <h1 className="text-3xl font-bold">External Banks</h1>
                <Button onClick={openCreate}>
                    Add Bank
                </Button>
            </div>

            <Card>
                <CardHeader>
                    <CardTitle>Configured Banks</CardTitle>
                    <CardDescription>
                        Manage external banks.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <DataTable
                        data={banks}
                        columns={columns}
                        searchableKeys={["name", "type", "code", "institutionCode"]}
                        pageSize={10}
                        searchPlaceholder="Search banks..."
                        showRowNumbers

                    />
                </CardContent>
            </Card>

            <ExternalBankDialog
                open={isDialogOpen}
                onOpenChange={setIsDialogOpen}
                mode={dialogMode}
                initialData={selectedBank}
            />
        </div>
    );
}
