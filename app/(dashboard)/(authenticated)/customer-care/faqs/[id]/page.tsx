"use client";

import * as React from "react";
import { useRouter, useParams } from "next/navigation";
import { gql, useQuery, useMutation } from "@apollo/client";
import { ArrowLeft, Save, Loader2, HelpCircle, Layout, ListOrdered, AlertTriangle, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { useI18n } from "@/components/providers/i18n-provider";
import { FdhActionButton } from "@/components/ui/fdh-action-button";

interface FAQ {
    id: string;
    question: string;
    answer: string;
    category: string | null;
    isActive: boolean;
    order: number;
}

const GET_FAQ = gql`
  query GetFAQ($id: ID!) {
    faq(id: $id) {
      id
      question
      answer
      category
      isActive
      order
    }
  }
`;

const UPDATE_FAQ = gql`
  mutation UpdateFAQ($id: ID!, $input: UpdateFAQInput!) {
    updateFAQ(id: $id, input: $input) {
      id
      question
    }
  }
`;

export default function EditFAQPage() {
    const router = useRouter();
    const params = useParams();
    const { translate } = useI18n();
    const id = params.id as string;

    const [question, setQuestion] = React.useState("");
    const [answer, setAnswer] = React.useState("");
    const [category, setCategory] = React.useState("");
    const [order, setOrder] = React.useState(0);
    const [isActive, setIsActive] = React.useState(true);
    const [initialized, setInitialized] = React.useState(false);

    const { data, loading, error, refetch } = useQuery<{ faq: FAQ }>(
        GET_FAQ,
        { variables: { id }, skip: !id }
    );

    const [updateFAQ, { loading: saving }] = useMutation(UPDATE_FAQ, {
        onCompleted: () => {
            toast.success(translate("common.toasts.saveSuccess") || "FAQ updated successfully");
            router.push("/customer-care/faqs");
        },
        onError: (err) => {
            toast.error(`${translate("common.toasts.saveFailed") || "Failed to update"}: ${err.message}`);
        },
    });

    // Initialize form with fetched data
    React.useEffect(() => {
        if (data?.faq && !initialized) {
            setQuestion(data.faq.question);
            setAnswer(data.faq.answer);
            setCategory(data.faq.category || "");
            setOrder(data.faq.order);
            setIsActive(data.faq.isActive);
            setInitialized(true);
        }
    }, [data, initialized]);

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

        updateFAQ({
            variables: {
                id,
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

    if (loading) {
        return (
            <div className="min-h-screen bg-background flex items-center justify-center">
                <div className="flex flex-col items-center gap-4">
                    <Loader2 className="w-10 h-10 animate-spin text-[#f59e0b] opacity-50" />
                    <p className="text-sm text-muted-foreground animate-pulse">
                        Retrieving FAQ details...
                    </p>
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="min-h-screen bg-background flex items-center justify-center p-4">
                <Card className="max-w-md w-full border-red-100 dark:border-red-900/50 bg-red-50 dark:bg-red-900/20">
                    <CardHeader className="text-center">
                        <AlertTriangle className="w-12 h-12 text-red-500 mx-auto mb-2" />
                        <CardTitle className="text-red-900">Failed to Load FAQ</CardTitle>
                        <CardDescription className="text-destructive opacity-80">
                            {error.message}
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="flex justify-center gap-3">
                        <Button variant="outline" onClick={() => router.back()} className="border-red-200 dark:border-red-800 text-red-800 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/30 dark:bg-red-900/30">
                            Go Back
                        </Button>
                        <Button onClick={() => refetch()} className="bg-red-600 hover:bg-red-700 text-white border-none">
                            <RefreshCw className="w-4 h-4 mr-2" />
                            Retry
                        </Button>
                    </CardContent>
                </Card>
            </div>
        );
    }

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
                            {translate("common.actions.edit")} {translate("common.entities.faq")}
                        </h1>
                        <p className="text-muted-foreground">
                            Update the contents, classification, or visibility status of this FAQ.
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
                                    rows={8}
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
