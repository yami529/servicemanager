"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { gql, useMutation } from "@apollo/client";
import { ArrowLeft, Save, Loader2, HelpCircle, Layout, ListOrdered } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { useI18n } from "@/components/providers/i18n-provider";
import { FdhActionButton } from "@/components/ui/fdh-action-button";

const CREATE_FAQ = gql`
  mutation CreateFAQ($input: CreateFAQInput!) {
    createFAQ(input: $input) {
      id
      question
    }
  }
`;

export default function NewFAQPage() {
    const router = useRouter();
    const { translate } = useI18n();

    const [question, setQuestion] = React.useState("");
    const [answer, setAnswer] = React.useState("");
    const [category, setCategory] = React.useState("");
    const [order, setOrder] = React.useState(0);
    const [isActive, setIsActive] = React.useState(true);

    const [createFAQ, { loading: saving }] = useMutation(CREATE_FAQ, {
        onCompleted: () => {
            toast.success(translate("common.toasts.saveSuccess") || "FAQ created successfully");
            router.push("/customer-care/faqs");
        },
        onError: (err) => {
            toast.error(`${translate("common.toasts.saveFailed") || "Failed to create"}: ${err.message}`);
        },
    });

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        if (!question.trim()) {
            toast.error("Question is required");
            return;
        }

        if (!answer.trim()) {
            toast.error("Answer is required");
            return;
        }

        createFAQ({
            variables: {
                input: {
                    question: question.trim(),
                    answer: answer.trim(),
                    category: category.trim() || null,
                    order: parseInt(order as any) || 0,
                    isActive,
                },
            },
        });
    };

    return (
        <div className="min-h-screen bg-background px-4 py-6">
            <div className="space-y-6">
                <div className="flex items-center gap-4">
                    <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => router.push("/customer-care/faqs")}
                        className="h-10 w-10 text-muted-foreground hover:text-foreground"
                    >
                        <ArrowLeft className="w-5 h-5" />
                    </Button>
                    <div className="flex flex-col gap-1">
                        <h1 className="text-3xl font-bold tracking-tight">
                            {translate("common.actions.create")} {translate("common.entities.faq")}
                        </h1>
                        <p className="text-muted-foreground">
                            Compose a new frequently asked question and provide a helpful answer.
                        </p>
                    </div>
                </div>

                <form onSubmit={handleSubmit} className="grid gap-6 max-w-4xl mx-auto">
                    <Card className="border-none shadow-sm">
                        <CardHeader>
                            <CardTitle className="text-lg font-semibold flex items-center gap-2">
                                <HelpCircle className="w-5 h-5 text-[#f59e0b]" />
                                Content & Identity
                            </CardTitle>
                            <CardDescription>
                                Enter the question and detailed answer for the user application.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-6">
                            <div className="space-y-2">
                                <Label htmlFor="question" className="text-sm font-medium">
                                    Question <span className="text-destructive">*</span>
                                </Label>
                                <Input
                                    id="question"
                                    placeholder="e.g., How do I reset my transaction PIN?"
                                    value={question}
                                    onChange={(e) => setQuestion(e.target.value)}
                                    className="h-10"
                                    required
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="answer" className="text-sm font-medium">
                                    Answer <span className="text-destructive">*</span>
                                </Label>
                                <Textarea
                                    id="answer"
                                    placeholder="Provide a clear and concise answer..."
                                    value={answer}
                                    onChange={(e) => setAnswer(e.target.value)}
                                    rows={6}
                                    className="resize-none"
                                    required
                                />
                            </div>
                        </CardContent>
                    </Card>

                    <Card className="border-none shadow-sm">
                        <CardHeader>
                            <CardTitle className="text-lg font-semibold flex items-center gap-2">
                                <Layout className="w-5 h-5 text-[#f59e0b]" />
                                Classification & Visibility
                            </CardTitle>
                            <CardDescription>
                                Organize the FAQ by category and control its visibility.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-6">
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label htmlFor="category" className="text-sm font-medium">Category</Label>
                                    <Input
                                        id="category"
                                        placeholder="e.g., Security, Transfers"
                                        value={category}
                                        onChange={(e) => setCategory(e.target.value)}
                                        className="h-10"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="order" className="text-sm font-medium">Display Order</Label>
                                    <div className="relative">
                                        <ListOrdered className="absolute left-3 top-2.5 w-4 h-4 text-muted-foreground" />
                                        <Input
                                            id="order"
                                            type="number"
                                            value={order}
                                            onChange={(e) => setOrder(parseInt(e.target.value) || 0)}
                                            className="h-10 pl-10"
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="flex items-center justify-between p-4 bg-muted/30 rounded-lg border border-dashed">
                                <div className="space-y-0.5">
                                    <Label htmlFor="isActive" className="text-sm font-medium">Publishing Status</Label>
                                    <p className="text-xs text-muted-foreground">
                                        Hidden FAQs won&apos;t be visible to users in the app.
                                    </p>
                                </div>
                                <Switch
                                    id="isActive"
                                    checked={isActive}
                                    onCheckedChange={setIsActive}
                                    className="data-[state=checked]:bg-green-500"
                                />
                            </div>
                        </CardContent>
                    </Card>

                    <div className="flex items-center gap-3 justify-end">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => router.push("/customer-care/faqs")}
                            className="w-32 h-10"
                        >
                            {translate("common.actions.cancel")}
                        </Button>
                        <FdhActionButton
                            variant="submit"
                            type="submit"
                            disabled={saving}
                            className="w-32 h-10"
                        >
                            {saving ? (
                                <>
                                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                    {translate("common.state.saving")}
                                </>
                            ) : (
                                <>
                                    <Save className="w-4 h-4 mr-2" />
                                    {translate("common.actions.save")}
                                </>
                            )}
                        </FdhActionButton>
                    </div>
                </form>
            </div>
        </div>
    );
}
