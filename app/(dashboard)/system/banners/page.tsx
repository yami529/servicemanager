"use client";

import { gql, useMutation, useQuery } from "@apollo/client";
import { useState } from "react";
import { TablePageCard } from "@/components/ui/table-page-card";
import { useI18n } from "@/components/providers/i18n-provider";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Plus, Trash2, Image as ImageIcon, ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import Image from "next/image";

const APP_BANNERS_QUERY = gql`
  query AppBanners($context: MobileUserContext!) {
    appBanners(context: $context) {
      id
      url
      context
      sortOrder
      createdAt
    }
  }
`;

const UPLOAD_BANNER = gql`
  mutation UploadBanner($file: Upload!, $context: MobileUserContext!) {
    uploadBanner(file: $file, context: $context) {
      id
      url
      context
    }
  }
`;

const DELETE_BANNER = gql`
  mutation DeleteBanner($id: ID!) {
    deleteBanner(id: $id)
  }
`;

const CONTEXT_OPTIONS = [
  "MOBILE_BANKING",
  "WALLET",
  "AGENT",
  "MERCHANT",
  "VILLAGE_BANKING",
];

export default function BannersPage() {
  const { translate } = useI18n();
  const [activeContext, setActiveContext] = useState<string>("MOBILE_BANKING");
  
  // Dialog states
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [bannerToDelete, setBannerToDelete] = useState<string | null>(null);

  // Form states
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadContext, setUploadContext] = useState<string>("MOBILE_BANKING");

  const { data, loading, error, refetch } = useQuery(APP_BANNERS_QUERY, {
    variables: { context: activeContext },
  });

  const [uploadBanner, { loading: uploading }] = useMutation(UPLOAD_BANNER, {
    onCompleted: () => {
      toast.success(translate("banners.uploadSuccess"));
      setUploadDialogOpen(false);
      setSelectedFile(null);
      refetch();
    },
    onError: (error) => {
      toast.error(error.message || translate("banners.uploadError"));
    },
  });

  const [deleteBanner, { loading: deleting }] = useMutation(DELETE_BANNER, {
    onCompleted: () => {
      toast.success(translate("banners.deleteSuccess"));
      setDeleteDialogOpen(false);
      setBannerToDelete(null);
      refetch();
    },
    onError: (error) => {
      toast.error(error.message || translate("banners.deleteError"));
    },
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setSelectedFile(e.target.files[0]);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;

    await uploadBanner({
      variables: {
        file: selectedFile,
        context: uploadContext,
      },
    });
  };

  const confirmDelete = async () => {
    if (!bannerToDelete) return;
    await deleteBanner({
      variables: { id: bannerToDelete },
    });
  };

  const banners = data?.appBanners || [];

  return (
    <>
      <TablePageCard
        title={translate("banners.title")}
        controls={
          <div className="flex items-center gap-4">
            <Select value={activeContext} onValueChange={setActiveContext}>
              <SelectTrigger className="w-[200px]">
                <SelectValue placeholder={translate("banners.contexts.selectContext")} />
              </SelectTrigger>
              <SelectContent>
                {CONTEXT_OPTIONS.map((ctx) => (
                  <SelectItem key={ctx} value={ctx}>
                    {translate(`banners.contexts.${ctx}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button onClick={() => setUploadDialogOpen(true)} size="sm">
              <Plus className="h-4 w-4 mr-2" />
              {translate("common.actions.new")} {translate("common.entities.banner")}
            </Button>
          </div>
        }
        error={error?.message}
      >
        {banners.length === 0 ? (
          <div className="text-center py-12">
            <ImageIcon className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
            <h3 className="text-lg font-medium">{translate("banners.emptyState.title")}</h3>
            <p className="text-sm text-muted-foreground mb-6">
              {translate("banners.emptyState.description")}
            </p>
            <Button onClick={() => setUploadDialogOpen(true)} variant="outline">
              <Plus className="h-4 w-4 mr-2" />
              {translate("common.actions.upload")}
            </Button>
          </div>
        ) : (
          <div className="border rounded-lg overflow-hidden">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead className="w-12 text-center">#</TableHead>
                  <TableHead>{translate("banners.preview")}</TableHead>
                  <TableHead>{translate("banners.context")}</TableHead>
                  <TableHead className="text-center">{translate("common.table.columns.createdAt")}</TableHead>
                  <TableHead className="text-right">{translate("common.table.columns.actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {banners.map((banner: any, index: number) => (
                  <TableRow key={banner.id}>
                    <TableCell className="text-center font-medium text-muted-foreground">
                      {index + 1}
                    </TableCell>
                    <TableCell>
                      <div className="relative h-16 w-32 rounded-md border bg-muted overflow-hidden">
                        <Image
                          src={banner.url}
                          alt={translate("banners.previewAlt")}
                          fill
                          className="object-cover"
                          unoptimized
                        />
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">
                        {translate(`banners.contexts.${banner.context}`)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-center text-sm text-muted-foreground">
                      {new Date(banner.createdAt).toLocaleDateString()}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button variant="ghost" size="icon" asChild title={translate("banners.viewOriginal")}>
                          <a href={banner.url} target="_blank" rel="noopener noreferrer">
                            <ExternalLink className="h-4 w-4" />
                          </a>
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-destructive hover:text-destructive hover:bg-destructive/10"
                          onClick={() => {
                            setBannerToDelete(banner.id);
                            setDeleteDialogOpen(true);
                          }}
                          title={translate("common.actions.delete")}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </TablePageCard>

      {/* Upload Dialog */}
      <Dialog open={uploadDialogOpen} onOpenChange={setUploadDialogOpen}>
        <DialogContent className="sm:max-w-[425px]">
          <form onSubmit={handleUploadSubmit}>
            <DialogHeader>
              <DialogTitle>{translate("banners.uploadTitle")}</DialogTitle>
              <DialogDescription>
                {translate("banners.uploadDescription")}
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="grid gap-2">
                <Label htmlFor="context">{translate("banners.fields.context")}</Label>
                <Select value={uploadContext} onValueChange={setUploadContext}>
                  <SelectTrigger>
                    <SelectValue placeholder={translate("banners.contexts.selectContext")} />
                  </SelectTrigger>
                  <SelectContent>
                    {CONTEXT_OPTIONS.map((ctx) => (
                      <SelectItem key={ctx} value={ctx}>
                        {translate(`banners.contexts.${ctx}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="file">{translate("banners.fields.file")}</Label>
                <Input
                  id="file"
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  required
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setUploadDialogOpen(false)}
                disabled={uploading}
              >
                {translate("common.actions.cancel")}
              </Button>
              <Button type="submit" disabled={uploading || !selectedFile}>
                {uploading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {translate("state.uploading")}
                  </>
                ) : (
                  translate("common.actions.upload")
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{translate("banners.deleteConfirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {translate("banners.deleteConfirmDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{translate("common.actions.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : translate("common.actions.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
