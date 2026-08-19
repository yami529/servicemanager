"use client";

import { useState } from "react";
import { FdhActionButton } from "@/components/ui/fdh-action-button";
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";
import { ExternalBankDialog } from "./external-bank-dialog";
import { ExternalBank } from "@prisma/client";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ApprovalGuardedActions } from "@/components/approvals/approval-guard";

interface ExternalBankDetailsViewProps {
    bank: ExternalBank;
}

export function ExternalBankDetailsView({ bank }: ExternalBankDetailsViewProps) {
    const router = useRouter();
    const [isDialogOpen, setIsDialogOpen] = useState(false);

    return (
        <div className="container mx-auto py-10 space-y-6">
            <div className="flex items-center gap-4">
                <FdhActionButton variant="back" size="icon" onClick={() => router.back()}>
                    <ArrowLeft className="h-4 w-4" />
                </FdhActionButton>
                <h1 className="text-3xl font-bold">{bank.name}</h1>
            </div>

            <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                        <CardTitle>Bank Details</CardTitle>
                        <CardDescription>Basic information</CardDescription>
                    </div>
                    <ApprovalGuardedActions entityType="ExternalBank" entityId={bank.id}>
                        <FdhActionButton variant="edit" onClick={() => setIsDialogOpen(true)}>
                            Edit Details
                        </FdhActionButton>
                    </ApprovalGuardedActions>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="grid gap-1">
                        <span className="text-sm font-medium text-muted-foreground">Name</span>
                        <span className="text-lg font-semibold">{bank.name}</span>
                    </div>
                    <div className="grid gap-1">
                        <span className="text-sm font-medium text-muted-foreground">Type</span>
                        <span className="text-lg">
                            {bank.type === "WALLET" ? "Mobile Network Operator" : "Bank"}
                        </span>
                    </div>
                    <div className="grid gap-1">
                        <span className="text-sm font-medium text-muted-foreground">Sort Code</span>
                        <span className="text-lg">{bank.code}</span>
                    </div>
                    <div className="grid gap-1">
                        <span className="text-sm font-medium text-muted-foreground">Institution Code</span>
                        <span className="text-lg">{bank.institutionCode || "Not Set"}</span>
                    </div>
                </CardContent>
            </Card>

            <ExternalBankDialog
                open={isDialogOpen}
                onOpenChange={setIsDialogOpen}
                mode="edit"
                initialData={bank}
            />
        </div>
    );
}
