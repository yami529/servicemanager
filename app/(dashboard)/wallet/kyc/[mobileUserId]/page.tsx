"use client";

import { useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useMutation, gql } from "@apollo/client";
import Link from "next/link";
import {
  ArrowLeft,
  Calendar,
  FileText,
  Briefcase,
  MapPin,
  ShieldCheck,
  Mail,
  Phone,
  User,
  CheckCircle,
  XCircle,
  Loader2,
  Image as ImageIcon,
  ClipboardList,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";

import { UploadDropzone } from "@/components/ui/upload-dropzone";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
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
import { useI18n } from "@/components/providers/i18n-provider";

const GET_MOBILE_USER_KYC = gql`
  query GetMobileUserKYC($mobileUserId: Int!) {
    mobileUserKYC(mobileUserId: $mobileUserId) {
      id
      mobileUserId
      dateOfBirth
      occupation
      employerName
      sourceOfFunds
      idNumber
      idImage
      nrbValidation
      nrbStatus
      nrbStatusReason
      kycComplete
      kycVerifiedAt
      createdAt
      updatedAt
      walletTier {
        name
      }
      formSubmissions {
        id
        formId
        formName
        position
        responses
        isStale
        formUpdatedAt
        createdAt
      }
      missingExtraRequirements {
        id
        formId
        position
        form {
          id
          name
        }
      }
      user {
        username
        phoneNumber
        customerNumber
        profile {
          firstName
          lastName
          email
          phone
          address
          city
          country
        }
      }
    }
  }
`;

const APPROVE_KYC_MUTATION = gql`
  mutation ApproveKyc($mobileUserId: Int!, $notes: String) {
    approveMobileUserKyc(mobileUserId: $mobileUserId, notes: $notes) {
      id
      kycComplete
    }
  }
`;

const REJECT_KYC_MUTATION = gql`
  mutation RejectKyc($mobileUserId: Int!, $reason: String!) {
    rejectMobileUserKyc(mobileUserId: $mobileUserId, reason: $reason) {
      id
      kycComplete
    }
  }
`;

const UPDATE_KYC_MUTATION = gql`
  mutation UpdateKyc($mobileUserId: Int!, $input: UpdateMobileUserKYCInput!) {
    updateMobileUserKYC(mobileUserId: $mobileUserId, input: $input) {
      id
      dateOfBirth
      occupation
      employerName
      sourceOfFunds
      idNumber
      idImage
    }
  }
`;

function KycInfoItem({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value?: string | null;
  icon?: React.ElementType;
}) {
  if (!value) return null;
  return (
    <div className="flex items-start gap-2 py-1.5">
      {Icon && <Icon className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />}
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-sm font-medium break-words">{value}</p>
      </div>
    </div>
  );
}

export default function KycDetailPage() {
  const { translate } = useI18n();
  const router = useRouter();
  const params = useParams();
  const mobileUserId = parseInt(params.mobileUserId as string, 10);

  const [imagePreviewOpen, setImagePreviewOpen] = useState(false);
  const [approveDialogOpen, setApproveDialogOpen] = useState(false);
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [notes, setNotes] = useState("");
  const [reason, setReason] = useState("");
  const [editForm, setEditForm] = useState({
    idNumber: "",
    idImage: "",
    dateOfBirth: "",
    occupation: "",
    employerName: "",
    sourceOfFunds: "",
  });


  const { data, loading, error, refetch } = useQuery(GET_MOBILE_USER_KYC, {
    variables: { mobileUserId },
    skip: !mobileUserId || isNaN(mobileUserId),
  });

  const kyc = data?.mobileUserKYC;

  const [approveKyc, { loading: approving }] = useMutation(APPROVE_KYC_MUTATION, {
    onCompleted: () => {
      toast.success(translate("common.status.success"));
      setApproveDialogOpen(false);
      setNotes("");
      router.push("/wallet/kyc");
    },
    onError: (err) => toast.error(err.message),
  });

  const [rejectKyc, { loading: rejecting }] = useMutation(REJECT_KYC_MUTATION, {
    onCompleted: () => {
      toast.success(translate("common.status.success"));
      setRejectDialogOpen(false);
      setReason("");
      router.push("/wallet/kyc");
    },
    onError: (err) => toast.error(err.message),
  });

  const [updateKyc, { loading: updating }] = useMutation(UPDATE_KYC_MUTATION, {
    onCompleted: () => {
      toast.success("KYC updated successfully");
      setEditDialogOpen(false);
      void refetch();
    },
    onError: (err) => toast.error(err.message),
  });

  const openEditDialog = useCallback(() => {
    if (!kyc) return;
    setEditForm({
      idNumber: kyc.idNumber || "",
      idImage: kyc.idImage || "",
      dateOfBirth: kyc.dateOfBirth ? kyc.dateOfBirth.split("T")[0] : "",
      occupation: kyc.occupation || "",
      employerName: kyc.employerName || "",
      sourceOfFunds: kyc.sourceOfFunds || "",
    });
    setEditDialogOpen(true);
  }, [kyc]);

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const input: Record<string, unknown> = {};
    input.idNumber = editForm.idNumber.trim() || null;
    input.idImage = editForm.idImage.trim() || null;
    input.dateOfBirth = editForm.dateOfBirth
      ? new Date(editForm.dateOfBirth).toISOString()
      : null;
    input.occupation = editForm.occupation.trim() || null;
    input.employerName = editForm.employerName.trim() || null;
    input.sourceOfFunds = editForm.sourceOfFunds.trim() || null;
    await updateKyc({ variables: { mobileUserId, input } });
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background px-4 py-6">
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      </div>
    );
  }

  if (error || !kyc) {
    return (
      <div className="min-h-screen bg-background px-4 py-6">
        <p className="text-sm text-destructive">
          {error?.message || translate("wallet.kyc.notFound")}
        </p>
        <Button variant="outline" className="mt-4 text-muted-foreground" asChild>
          <Link href="/wallet/kyc">
            <ArrowLeft className="mr-2 h-4 w-4" />
            {translate("common.actions.back")}
          </Link>
        </Button>
      </div>
    );
  }

  const profile = kyc.user?.profile;
  const fullName = profile?.firstName && profile?.lastName
    ? `${profile.firstName} ${profile.lastName}`
    : profile?.firstName || profile?.lastName || kyc.user?.username || translate("common.status.unknown");

  const requiredKycFields = [
    { key: "idNumber", label: translate("wallet.kycFields.id_number") },
    { key: "idImage", label: translate("wallet.kycFields.id_image") },
    { key: "dateOfBirth", label: translate("wallet.kycFields.date_of_birth") },
    { key: "occupation", label: translate("wallet.kycFields.occupation") },
    { key: "employerName", label: translate("wallet.kycFields.employer_name") },
    { key: "sourceOfFunds", label: translate("wallet.kycFields.source_of_funds") },
  ];

  const missingBasicFields = requiredKycFields.filter((f) => !kyc[f.key as keyof typeof kyc]);
  const hasMissingForms = (kyc.missingExtraRequirements?.length || 0) > 0;
  const hasStaleForms = (kyc.formSubmissions || []).some((s: any) => s.isStale);
  const canApprove = missingBasicFields.length === 0 && !hasMissingForms && !hasStaleForms;

  return (
    <div className="min-h-screen bg-background px-4 py-6">
      {/* Header */}
      <div className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="outline" size="sm" className="text-muted-foreground" asChild>
            <Link href="/wallet/kyc">
              <ArrowLeft className="mr-2 h-4 w-4" />
              {translate("common.actions.back")}
            </Link>
          </Button>
          <div>
            <h1 className="text-xl font-semibold">{translate("wallet.kyc.dialogs.viewTitle")}</h1>
            <p className="text-sm text-muted-foreground">
              {fullName} — {translate("wallet.kyc.dialogs.viewDesc")}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={openEditDialog}
          >
            {translate("common.actions.edit")}
          </Button>
          {!kyc.kycComplete && canApprove && (
            <Button
              variant="default"
              onClick={() => setApproveDialogOpen(true)}
            >
              <CheckCircle size={16} className="mr-2" />
              {translate("common.actions.approve")}
            </Button>
          )}
          {!kyc.kycComplete && (
            <Button
              variant="destructive"
              onClick={() => setRejectDialogOpen(true)}
            >
              <XCircle size={16} className="mr-2" />
              {translate("common.actions.reject")}
            </Button>
          )}
          {kyc.kycComplete && (
            <Badge variant="secondary" className="text-sm">
              <CheckCircle size={14} className="mr-1" />
              {translate("common.status.verified")}
            </Badge>
          )}
        </div>
      </div>

      {!kyc.kycComplete && !canApprove && (
        <div className="mb-6 rounded-lg border border-destructive bg-destructive/10 p-4 space-y-1">
          <p className="text-sm font-medium text-destructive">
            {translate("wallet.kyc.cannotApproveTitle")}
          </p>
          {missingBasicFields.length > 0 && (
            <p className="text-xs text-destructive/80">
              {translate("wallet.kyc.cannotApproveDesc")} {missingBasicFields.map((f) => f.label).join(", ")}
            </p>
          )}
          {hasMissingForms && (
            <p className="text-xs text-destructive/80">
              Missing forms: {kyc.missingExtraRequirements.map((r: any) => r.form?.name || r.formId).join(", ")}
            </p>
          )}
          {hasStaleForms && (
            <p className="text-xs text-destructive/80">
              Stale forms (form changed after submission): {kyc.formSubmissions.filter((s: any) => s.isStale).map((s: any) => s.formName).join(", ")}
            </p>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main Info */}
        <div className="lg:col-span-2 space-y-6">
          {/* Personal Information */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <User className="h-4 w-4 text-primary" />
                {translate("wallet.kyc.dialogs.personalInfo")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4">
                <KycInfoItem
                  label={translate("wallet.kycFields.date_of_birth")}
                  value={kyc.dateOfBirth ? new Date(kyc.dateOfBirth).toLocaleDateString() : null}
                  icon={Calendar}
                />
                <KycInfoItem
                  label={translate("wallet.kycFields.occupation")}
                  value={kyc.occupation}
                  icon={Briefcase}
                />
                <KycInfoItem
                  label={translate("wallet.kycFields.employer_name")}
                  value={kyc.employerName}
                  icon={Briefcase}
                />
                <KycInfoItem
                  label={translate("wallet.kycFields.source_of_funds")}
                  value={kyc.sourceOfFunds}
                  icon={FileText}
                />
              </div>
            </CardContent>
          </Card>

          {/* Identity Information */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-primary" />
                {translate("wallet.kyc.dialogs.identityInfo")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4">
                <KycInfoItem
                  label={translate("wallet.kycFields.id_number")}
                  value={kyc.idNumber}
                  icon={FileText}
                />
                <KycInfoItem
                  label={translate("wallet.kyc.dialogs.walletTier")}
                  value={kyc.walletTier?.name}
                  icon={ShieldCheck}
                />
                <KycInfoItem
                  label={translate("wallet.kycFields.nrb_validation")}
                  value={
                    kyc.nrbValidation != null
                      ? kyc.nrbValidation
                        ? translate("wallet.kyc.validated")
                        : translate("wallet.kyc.notValidated")
                      : null
                  }
                  icon={ShieldCheck}
                />
                <KycInfoItem label={translate("wallet.kyc.nrbStatus")} value={kyc.nrbStatus} icon={ShieldCheck} />
                <KycInfoItem label={translate("wallet.kyc.nrbReason")} value={kyc.nrbStatusReason} icon={ShieldCheck} />
              </div>
            </CardContent>
          </Card>

          {/* ID Document */}
          {kyc.idImage && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <ImageIcon className="h-4 w-4 text-primary" />
                  {translate("wallet.kyc.dialogs.idDocument")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="rounded-lg border overflow-hidden">
                  <img
                    src={kyc.idImage}
                    alt={translate("wallet.kyc.dialogs.idDocument")}
                    className="w-full h-auto max-h-80 object-contain bg-muted cursor-pointer"
                    onClick={() => setImagePreviewOpen(true)}
                  />
                </div>
                <p className="text-xs text-muted-foreground mt-2">
                  {translate("wallet.kyc.clickToExpand")}
                </p>
              </CardContent>
            </Card>
          )}

          {/* Extra Requirements — Form Submissions */}
          {(kyc.formSubmissions?.length > 0 || kyc.missingExtraRequirements?.length > 0) && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <ClipboardList className="h-4 w-4 text-primary" />
                  Extra Requirements
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Missing forms */}
                {kyc.missingExtraRequirements?.map((req: any) => (
                  <div
                    key={req.id}
                    className="rounded-lg border border-dashed border-border bg-muted/50 p-3"
                  >
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-muted-foreground" />
                      <span className="text-sm font-medium">{req.form?.name || req.formId}</span>
                      <Badge variant="outline" className="text-[10px]">
                        Not submitted
                      </Badge>
                    </div>
                  </div>
                ))}

                {/* Submitted forms */}
                {kyc.formSubmissions?.map((sub: any) => (
                  <div
                    key={sub.id}
                    className={`rounded-lg border p-3 ${sub.isStale ? 'border-border bg-muted/50' : 'bg-muted/30'}`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <ClipboardList className="h-4 w-4 text-muted-foreground" />
                        <span className="text-sm font-medium">{sub.formName}</span>
                        {sub.isStale && (
                          <Badge variant="outline" className="text-[10px]">
                            Form changed — re-submission required
                          </Badge>
                        )}
                        {!sub.isStale && (
                          <Badge variant="secondary" className="text-[10px]">
                            Submitted
                          </Badge>
                        )}
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {new Date(sub.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    {sub.responses && typeof sub.responses === 'object' && (
                      <div className="mt-2 space-y-1 pl-6">
                        {Object.entries(sub.responses).map(([key, value]) => (
                          <div key={key} className="flex items-start gap-2 text-xs">
                            <span className="text-muted-foreground shrink-0">{key}:</span>
                            <span className="font-medium break-words">{String(value)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          {/* Contact Info */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Phone className="h-4 w-4 text-primary" />
                {translate("wallet.kyc.dialogs.contactInfo")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-1">
                <KycInfoItem label={translate("wallet.kyc.phoneNumber")} value={kyc.user?.phoneNumber} icon={Phone} />
                <KycInfoItem label={translate("wallet.kyc.email")} value={profile?.email} icon={Mail} />
                <KycInfoItem label={translate("wallet.kyc.username")} value={kyc.user?.username} icon={User} />
                <KycInfoItem label={translate("wallet.kyc.customerNumber")} value={kyc.user?.customerNumber} icon={FileText} />
              </div>
            </CardContent>
          </Card>

          {/* Address */}
          {(profile?.address || profile?.city || profile?.country) && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-primary" />
                  {translate("wallet.kyc.dialogs.addressInfo")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-1">
                  <KycInfoItem label={translate("wallet.kyc.address")} value={profile?.address} icon={MapPin} />
                  <KycInfoItem label={translate("wallet.kyc.city")} value={profile?.city} icon={MapPin} />
                  <KycInfoItem label={translate("wallet.kyc.country")} value={profile?.country} icon={MapPin} />
                </div>
              </CardContent>
            </Card>
          )}

          {/* Meta */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{translate("wallet.kyc.submissionDetails")}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{translate("wallet.kyc.submitted")}</span>
                  <span>{new Date(kyc.createdAt).toLocaleString()}</span>
                </div>
                {kyc.kycVerifiedAt && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{translate("common.status.verified")}</span>
                    <span>{new Date(kyc.kycVerifiedAt).toLocaleString()}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{translate("wallet.kyc.lastUpdated")}</span>
                  <span>{new Date(kyc.updatedAt).toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{translate("wallet.kyc.userId")}</span>
                  <span className="font-mono">{kyc.mobileUserId}</span>
                </div>
                <Separator />
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Status</span>
                  <Badge variant={kyc.kycComplete ? "secondary" : "outline"}>
                    {kyc.kycComplete ? translate("common.status.verified") : translate("common.status.pending")}
                  </Badge>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Image Preview Dialog */}
      <Dialog open={imagePreviewOpen} onOpenChange={setImagePreviewOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{translate("wallet.kyc.dialogs.previewTitle")}</DialogTitle>
            <DialogDescription>
              {fullName} — {kyc.idNumber || translate("wallet.kyc.columns.noIdNumber")}
            </DialogDescription>
          </DialogHeader>
          <div className="relative aspect-video w-full overflow-hidden rounded-lg border bg-muted">
            {kyc.idImage ? (
              <img
                src={kyc.idImage}
                alt={translate("wallet.kyc.dialogs.idDocument")}
                className="object-contain w-full h-full"
              />
            ) : (
              <div className="flex items-center justify-center h-full">
                <p className="text-muted-foreground">{translate("wallet.kyc.dialogs.noImage")}</p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" className="text-muted-foreground" onClick={() => setImagePreviewOpen(false)}>
              {translate("common.actions.close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Approve Dialog */}
      <AlertDialog open={approveDialogOpen} onOpenChange={setApproveDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{translate("wallet.kyc.dialogs.approveTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {translate("wallet.kyc.dialogs.approveDesc")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="py-4 space-y-2">
            <Label htmlFor="notes">{translate("wallet.kyc.dialogs.internalNotes")}</Label>
            <Input
              id="notes"
              placeholder={translate("wallet.kyc.dialogs.notesPlaceholder")}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={approving}>
              {translate("common.actions.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-primary text-primary-foreground hover:bg-primary/90"
              disabled={approving}
              onClick={(e) => {
                e.preventDefault();
                approveKyc({ variables: { mobileUserId: kyc.mobileUserId, notes } });
              }}
            >
              {approving && <Loader2 size={14} className="mr-2 animate-spin" />}
              {translate("common.actions.approve")} {translate("wallet.kyc.dialogs.verification")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Reject Dialog */}
      <AlertDialog open={rejectDialogOpen} onOpenChange={setRejectDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{translate("wallet.kyc.dialogs.rejectTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {translate("wallet.kyc.dialogs.rejectDesc")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="py-4 space-y-2">
            <Label htmlFor="reason">{translate("wallet.kyc.dialogs.rejectionReason")}</Label>
            <Input
              id="reason"
              placeholder={translate("wallet.kyc.dialogs.reasonPlaceholder")}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={rejecting}>
              {translate("common.actions.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={rejecting || !reason.trim()}
              onClick={(e) => {
                e.preventDefault();
                rejectKyc({ variables: { mobileUserId: kyc.mobileUserId, reason } });
              }}
            >
              {rejecting && <Loader2 size={14} className="mr-2 animate-spin" />}
              {translate("common.actions.reject")} {translate("wallet.kyc.dialogs.verification")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Edit KYC Dialog */}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit KYC Details</DialogTitle>
            <DialogDescription>
              Update the KYC information for this wallet user.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleEditSubmit} className="space-y-4 py-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="editIdNumber">{translate("wallet.kycFields.id_number")}</Label>
                <Input
                  id="editIdNumber"
                  value={editForm.idNumber}
                  onChange={(e) => setEditForm((f) => ({ ...f, idNumber: e.target.value }))}
                  placeholder="e.g. AB123456"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="editDateOfBirth">{translate("wallet.kycFields.date_of_birth")}</Label>
                <Input
                  id="editDateOfBirth"
                  type="date"
                  value={editForm.dateOfBirth}
                  onChange={(e) => setEditForm((f) => ({ ...f, dateOfBirth: e.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label>{translate("wallet.kycFields.id_image")}</Label>
              <UploadDropzone
                value={editForm.idImage}
                onChange={(url) => setEditForm((f) => ({ ...f, idImage: url }))}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="editOccupation">{translate("wallet.kycFields.occupation")}</Label>
                <Input
                  id="editOccupation"
                  value={editForm.occupation}
                  onChange={(e) => setEditForm((f) => ({ ...f, occupation: e.target.value }))}
                  placeholder="e.g. Engineer"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="editEmployerName">{translate("wallet.kycFields.employer_name")}</Label>
                <Input
                  id="editEmployerName"
                  value={editForm.employerName}
                  onChange={(e) => setEditForm((f) => ({ ...f, employerName: e.target.value }))}
                  placeholder="e.g. FDH Bank"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="editSourceOfFunds">{translate("wallet.kycFields.source_of_funds")}</Label>
              <Input
                id="editSourceOfFunds"
                value={editForm.sourceOfFunds}
                onChange={(e) => setEditForm((f) => ({ ...f, sourceOfFunds: e.target.value }))}
                placeholder="e.g. Salary, Business"
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditDialogOpen(false)}
                disabled={updating}
              >
                {translate("common.actions.cancel")}
              </Button>
              <Button type="submit" disabled={updating}>
                {updating && <Loader2 size={14} className="mr-2 animate-spin" />}
                {translate("common.actions.save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
