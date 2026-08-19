"use client";

import { useState } from "react";
import { Upload, Loader2, FileText } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/components/providers/i18n-provider";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { FdhActionButton } from "@/components/ui/fdh-action-button";

interface PrivacyUploadDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSuccess: () => void;
}

export function PrivacyUploadDialog({ open, onOpenChange, onSuccess }: PrivacyUploadDialogProps) {
    const { translate } = useI18n();
    const [file, setFile] = useState<File | null>(null);
    const [isUploading, setIsUploading] = useState(false);

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            setFile(e.target.files[0]);
        }
    };

    const handleUpload = async () => {
        if (!file) return;
        setIsUploading(true);

        const formData = new FormData();
        formData.append("file", file);

        try {
            const response = await fetch("/api/privacy/upload", {
                method: "POST",
                body: formData,
            });

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error || "Upload failed");
            }

            toast.success("Privacy policy uploaded successfully");
            setFile(null);
            onSuccess();
            onOpenChange(false);
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setIsUploading(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Upload New Version</DialogTitle>
                    <DialogDescription>
                        Upload a new PDF version of the Privacy Policy. This will not auto-publish it.
                    </DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 py-4">
                    <div className="grid w-full items-center gap-1.5">
                        <Label htmlFor="privacy-upload">Privacy Policy PDF</Label>
                        <div className="flex items-center gap-2">
                            <Input
                                id="privacy-upload"
                                type="file"
                                accept=".pdf"
                                onChange={handleFileChange}
                                disabled={isUploading}
                                className="col-span-3"
                            />
                        </div>
                    </div>
                    {file && (
                        <div className="flex items-center gap-2 p-3 bg-muted/50 rounded-md border text-sm">
                            <FileText className="w-4 h-4 text-blue-500" />
                            <span className="truncate flex-1">{file.name}</span>
                            <span className="text-xs text-muted-foreground">
                                {(file.size / 1024).toFixed(1)} KB
                            </span>
                        </div>
                    )}
                </div>
                <DialogFooter className="sm:justify-between">
                    <Button
                        type="button"
                        variant="secondary"
                        onClick={() => onOpenChange(false)}
                        disabled={isUploading}
                    >
                        Cancel
                    </Button>
                    <FdhActionButton
                        variant="submit"
                        type="button"
                        onClick={handleUpload}
                        disabled={!file || isUploading}
                    >
                        {isUploading ? (
                            <>
                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                {translate("common.state.uploading") || "Uploading..."}
                            </>
                        ) : (
                            <>
                                <Upload className="mr-2 h-4 w-4" />
                                {translate("common.actions.upload") || "Upload"}
                            </>
                        )}
                    </FdhActionButton>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
