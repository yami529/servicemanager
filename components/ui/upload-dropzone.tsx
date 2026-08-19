"use client";

import { useState, useRef, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Upload, X, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

interface UploadDropzoneProps {
  value?: string;
  onChange: (url: string) => void;
  bucket?: string;
  category?: string;
  accept?: string;
  maxImageSize?: number;
  maxPdfSize?: number;
  className?: string;
}

export function UploadDropzone({
  value,
  onChange,
  bucket = "kyc-documents",
  category,
  accept = "image/jpeg,image/png,image/webp,application/pdf",
  maxImageSize = 5 * 1024 * 1024,
  maxPdfSize = 10 * 1024 * 1024,
  className,
}: UploadDropzoneProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(value || null);
  const [previewType, setPreviewType] = useState<"image" | "pdf" | null>(
    value?.toLowerCase().endsWith(".pdf") ? "pdf" : value ? "image" : null
  );
  const [isDragging, setIsDragging] = useState(false);

  const handleUpload = useCallback(
    async (file: File) => {
      const isImage = file.type.startsWith("image/");
      const isPdf = file.type === "application/pdf";
      if (!isImage && !isPdf) {
        toast.error("Only image or PDF files are allowed");
        return;
      }
      const maxSize = isPdf ? maxPdfSize : maxImageSize;
      if (file.size > maxSize) {
        toast.error(`File must be smaller than ${maxSize / (1024 * 1024)}MB`);
        return;
      }

      setUploading(true);
      const localPreview = URL.createObjectURL(file);
      setPreviewUrl(localPreview);
      setPreviewType(isPdf ? "pdf" : "image");

      const formData = new FormData();
      formData.append("file", file);
      formData.append("bucket", bucket);
      formData.append("category", category ?? (isPdf ? "document" : "image"));

      try {
        const res = await fetch("/api/upload", {
          method: "POST",
          body: formData,
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json.error || json.message || "Upload failed");
        }
        onChange(json.data.url);
        toast.success("File uploaded");
      } catch (err: any) {
        toast.error(`Upload failed: ${err.message}`);
        setPreviewUrl(value || null);
        setPreviewType(
          value?.toLowerCase().endsWith(".pdf") ? "pdf" : value ? "image" : null
        );
        onChange("");
      } finally {
        setUploading(false);
      }
    },
    [bucket, category, maxImageSize, maxPdfSize, onChange, value]
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleUpload(file);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleUpload(file);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const removeFile = () => {
    onChange("");
    setPreviewUrl(null);
    setPreviewType(null);
  };

  return (
    <div className={className}>
      <input
        ref={fileInputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={handleFileChange}
      />

      {previewUrl ? (
        <div className="relative rounded-lg border overflow-hidden bg-muted">
          {previewType === "pdf" ? (
            <div className="flex flex-col items-center justify-center py-12 px-4 gap-3">
              <FileText className="h-16 w-16 text-destructive" />
              <p className="text-sm font-medium text-foreground">PDF Document</p>
              <a
                href={previewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-primary hover:underline"
                onClick={(e) => e.stopPropagation()}
              >
                Open PDF
              </a>
            </div>
          ) : (
            <img
              src={previewUrl}
              alt="Preview"
              className="w-full h-auto max-h-64 object-contain"
            />
          )}
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className="absolute top-2 right-2"
            onClick={removeFile}
          >
            <X className="h-4 w-4 mr-1" />
            Remove
          </Button>
          {uploading && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/40">
              <Loader2 className="h-8 w-8 text-white animate-spin" />
            </div>
          )}
        </div>
      ) : (
        <div
          onClick={() => fileInputRef.current?.click()}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          className={cn(
            "relative cursor-pointer rounded-lg border-2 border-dashed p-8",
            "transition-colors text-center",
            isDragging
              ? "border-primary bg-primary/5"
              : "border-muted-foreground/25 hover:border-muted-foreground/50 hover:bg-muted/50"
          )}
        >
          {uploading ? (
            <div className="flex flex-col items-center gap-2">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground">Uploading...</p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <div className="rounded-full bg-primary/10 p-3">
                <Upload className="h-6 w-6 text-primary" />
              </div>
              <p className="text-sm font-medium">Upload ID Document</p>
              <p className="text-xs text-muted-foreground">
                JPEG, PNG, PDF (max 5–10MB)
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
