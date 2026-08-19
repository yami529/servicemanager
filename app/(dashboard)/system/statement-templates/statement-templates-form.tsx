"use client";

import { useEffect, useState, useRef } from "react";
import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useI18n } from "@/components/providers/i18n-provider";
import { updateStatementPdfTemplate, previewStatementTemplate } from "./actions";
import type { StatementPdfTemplateId } from "@/lib/services/pdf/statement-templates";
import { Loader2, Eye } from "lucide-react";

interface StatementTemplatesFormProps {
    templates: { id: StatementPdfTemplateId; label: string }[];
    currentTemplate: StatementPdfTemplateId;
}

function useActionToast(state: any, router: ReturnType<typeof useRouter>) {
    const toastedRef = useRef<string | null>(null);

    useEffect(() => {
        if (!state?.message) return;

        const resultKey = `${state.success}-${state.message}-${state.approvalRequired ?? ""}`;
        if (toastedRef.current === resultKey) return;
        toastedRef.current = resultKey;

        if (state.approvalRequired) {
            toast.success("Submitted for approval", { description: state.message });
            router.push("/administration/approvals");
        } else if (state.success) {
            toast.success("Success", { description: state.message });
        } else {
            toast.error("Error", { description: state.message });
        }
    }, [state, router]);
}

export function StatementTemplatesForm({ templates, currentTemplate }: StatementTemplatesFormProps) {
    const { translate } = useI18n();
    const router = useRouter();

    const [saveState, saveAction, isSavePending] = useActionState(updateStatementPdfTemplate, {
        message: "",
        success: false,
    });

    useActionToast(saveState, router);

    const [selectedTemplate, setSelectedTemplate] = useState<StatementPdfTemplateId>(currentTemplate);
    const [previewingId, setPreviewingId] = useState<StatementPdfTemplateId | null>(null);

    async function handlePreview(templateId: StatementPdfTemplateId) {
        setPreviewingId(templateId);
        try {
            const result = await previewStatementTemplate(templateId);
            if (result.success && result.url) {
                window.open(result.url, "_blank");
            } else {
                toast.error("Error", { description: result.message || "Failed to generate preview" });
            }
        } catch (error) {
            toast.error("Error", { description: error instanceof Error ? error.message : "Failed to generate preview" });
        } finally {
            setPreviewingId(null);
        }
    }

    return (
        <div className="container mx-auto py-10">
            <h1 className="text-3xl font-bold mb-2">{translate("statementTemplates.title")}</h1>
            <p className="text-muted-foreground mb-8">
                {translate("statementTemplates.description")}
            </p>

            <form action={saveAction} className="space-y-6">
                <RadioGroup
                    name="templateId"
                    value={selectedTemplate}
                    onValueChange={(value) => setSelectedTemplate(value as StatementPdfTemplateId)}
                    className="grid gap-6 md:grid-cols-2"
                >
                    {templates.map((template) => (
                        <Card key={template.id} className="relative">
                            <CardHeader>
                                <CardTitle>{template.label}</CardTitle>
                                <CardDescription>
                                    Statement template {template.label}
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <div className="flex items-center space-x-2">
                                    <RadioGroupItem value={template.id} id={`template-${template.id}`} />
                                    <Label htmlFor={`template-${template.id}`} className="cursor-pointer">
                                        Use {template.label} template
                                    </Label>
                                </div>
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => handlePreview(template.id)}
                                    disabled={previewingId === template.id}
                                >
                                    {previewingId === template.id ? (
                                        <>
                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                            {translate("statementTemplates.previewing")}
                                        </>
                                    ) : (
                                        <>
                                            <Eye className="mr-2 h-4 w-4" />
                                            {translate("statementTemplates.preview")}
                                        </>
                                    )}
                                </Button>
                            </CardContent>
                        </Card>
                    ))}
                </RadioGroup>

                <div className="flex items-center gap-4 pt-4">
                    <Button type="submit" disabled={isSavePending}>
                        {isSavePending ? (
                            <>
                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                {translate("statementTemplates.saving")}
                            </>
                        ) : (
                            translate("statementTemplates.save")
                        )}
                    </Button>
                </div>
            </form>
        </div>
    );
}
