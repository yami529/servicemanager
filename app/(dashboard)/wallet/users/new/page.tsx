"use client";

import { useState } from "react";
import { useQuery, gql } from "@apollo/client";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { UploadDropzone } from "@/components/ui/upload-dropzone";
import {
  ArrowLeft,
  Loader2,
  UserPlus,
  ClipboardList,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/components/providers/i18n-provider";
import { useApprovalMutation } from "@/hooks/use-approval-mutation";

const GET_WALLET_TIERS = gql`
  query GetWalletTiers {
    walletTiers {
      id
      name
      position
      extraRequirements {
        id
        formId
        position
        form {
          id
          name
        }
      }
    }
  }
`;

const CREATE_WALLET_USER = gql`
  mutation CreateWalletUser($input: CreateWalletUserInput!) {
    createWalletUser(input: $input) {
      user {
        id
        phoneNumber
      }
      tempPassword
    }
  }
`;

type TierOption = {
  id: number;
  name: string;
  extraRequirements: {
    id: number;
    formId: string;
    position: number;
    form: { id: string; name: string } | null;
  }[];
};

export default function CreateWalletUserPage() {
  const router = useRouter();
  const { translate } = useI18n();
  const { data: tiersData, loading: tiersLoading } =
    useQuery(GET_WALLET_TIERS);
  const tiers: TierOption[] = tiersData?.walletTiers ?? [];

  const [walletTierId, setWalletTierId] = useState<string>("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [idNumber, setIdNumber] = useState("");
  const [idImage, setIdImage] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [occupation, setOccupation] = useState("");
  const [employerName, setEmployerName] = useState("");
  const [sourceOfFunds, setSourceOfFunds] = useState("");
  const [autoApproveKyc, setAutoApproveKyc] = useState(false);

  const [createdUser, setCreatedUser] = useState<{
    id: string;
    tempPassword: string;
  } | null>(null);

  const selectedTier = tiers.find(
    (t) => String(t.id) === walletTierId
  );

  const [createWalletUser, { loading }] = useApprovalMutation(CREATE_WALLET_USER, {
    checkSuccess: (data) => !!data?.createWalletUser,
    successMessage: "wallet.users.createSuccess",
    onSuccess: (data) => {
      const user = data.createWalletUser.user;
      const tempPassword = data.createWalletUser.tempPassword;
      setCreatedUser({ id: user.id, tempPassword });
    },
    onApprovalRequired: () => {
      router.push("/wallet/users");
    },
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!phoneNumber.trim()) {
      toast.error(translate("wallet.users.phoneNumberRequired"));
      return;
    }
    if (!walletTierId) {
      toast.error(translate("wallet.users.tierRequired"));
      return;
    }

    const input: Record<string, unknown> = {
      phoneNumber: phoneNumber.trim(),
      walletTierId: parseInt(walletTierId),
      autoApproveKyc,
    };

    if (firstName.trim()) input.firstName = firstName.trim();
    if (lastName.trim()) input.lastName = lastName.trim();
    if (email.trim()) input.email = email.trim();
    if (idNumber.trim()) input.idNumber = idNumber.trim();
    if (idImage.trim()) input.idImage = idImage.trim();
    if (dateOfBirth) input.dateOfBirth = dateOfBirth;
    if (occupation.trim()) input.occupation = occupation.trim();
    if (employerName.trim()) input.employerName = employerName.trim();
    if (sourceOfFunds.trim()) input.sourceOfFunds = sourceOfFunds.trim();

    await createWalletUser({ variables: { input } });
  };

  return (
    <div className="min-h-screen bg-background px-4 py-6">
      <div className="mb-6 flex items-center gap-4">
        <Button variant="outline" size="sm" className="text-muted-foreground" asChild>
          <Link href="/wallet/users">
            <ArrowLeft className="h-4 w-4 mr-2" />
            {translate("common.actions.back")}
          </Link>
        </Button>
        <div>
          <h1 className="text-2xl font-semibold">
            {translate("wallet.users.createUser")}
          </h1>
          <p className="text-muted-foreground">
            {translate("wallet.users.createUserDesc")}
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserPlus className="h-5 w-5" />
            {translate("wallet.users.createUser")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Tier Selection */}
            <div className="space-y-3">
              <Label htmlFor="walletTierId" className="text-base font-medium">
                {translate("wallet.users.selectTier")}
                <span className="text-destructive ml-0.5">*</span>
              </Label>
              <Select
                value={walletTierId}
                onValueChange={setWalletTierId}
                disabled={tiersLoading}
              >
                <SelectTrigger id="walletTierId" className="w-full md:max-w-md">
                  <SelectValue
                    placeholder={
                      tiersLoading
                        ? translate("wallet.users.loadingTiers")
                        : translate("wallet.users.selectTierPlaceholder")
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {tiers.map((tier) => (
                    <SelectItem key={tier.id} value={String(tier.id)}>
                      {tier.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {translate("wallet.users.selectTierDesc")}
              </p>
            </div>

            {/* Two-column responsive grid for Contact + KYC */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Contact Information */}
              <div className="rounded-lg border bg-card p-5 space-y-5">
                <h3 className="text-sm font-semibold text-foreground uppercase tracking-wide">
                  {translate("wallet.users.contactInfo")}
                </h3>

                <div className="space-y-2">
                  <Label htmlFor="phoneNumber">
                    {translate("wallet.users.phoneNumber")}
                    <span className="text-destructive ml-0.5">*</span>
                  </Label>
                  <Input
                    id="phoneNumber"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder={translate("wallet.users.phoneNumberPlaceholder")}
                    required
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="firstName">
                      {translate("common.table.columns.firstName")}
                    </Label>
                    <Input
                      id="firstName"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder={translate("wallet.users.optionalFields")}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="lastName">
                      {translate("common.table.columns.lastName")}
                    </Label>
                    <Input
                      id="lastName"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder={translate("wallet.users.optionalFields")}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="email">
                    {translate("common.table.columns.email")}
                  </Label>
                  <Input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={translate("wallet.users.optionalFields")}
                  />
                </div>
              </div>

              {/* KYC Information */}
              {selectedTier ? (
                <div className="rounded-lg border bg-card p-5 space-y-5">
                  <h3 className="text-sm font-semibold text-foreground uppercase tracking-wide">
                    {translate("wallet.users.kycInfo")}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {translate("wallet.users.optionalFields")}
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="idNumber">
                        {translate("wallet.kycFields.id_number")}
                      </Label>
                      <Input
                        id="idNumber"
                        value={idNumber}
                        onChange={(e) => setIdNumber(e.target.value)}
                        placeholder={translate("wallet.users.idNumberPlaceholder")}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="dateOfBirth">
                        {translate("wallet.users.dateOfBirth")}
                      </Label>
                      <Input
                        id="dateOfBirth"
                        type="date"
                        value={dateOfBirth}
                        onChange={(e) => setDateOfBirth(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="occupation">
                        {translate("wallet.users.occupation")}
                      </Label>
                      <Input
                        id="occupation"
                        value={occupation}
                        onChange={(e) => setOccupation(e.target.value)}
                        placeholder={translate("wallet.users.occupationPlaceholder")}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="employerName">
                        {translate("wallet.users.employerName")}
                      </Label>
                      <Input
                        id="employerName"
                        value={employerName}
                        onChange={(e) => setEmployerName(e.target.value)}
                        placeholder={translate("wallet.users.employerNamePlaceholder")}
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="sourceOfFunds">
                      {translate("wallet.users.sourceOfFunds")}
                    </Label>
                    <Input
                      id="sourceOfFunds"
                      value={sourceOfFunds}
                      onChange={(e) => setSourceOfFunds(e.target.value)}
                      placeholder={translate("wallet.users.sourceOfFundsPlaceholder")}
                    />
                  </div>

                  {/* ID Image Upload */}
                  <div className="space-y-2">
                    <Label htmlFor="idImage">{translate("wallet.kycFields.id_image")}</Label>
                    <UploadDropzone
                      value={idImage}
                      onChange={setIdImage}
                    />
                  </div>

                  {/* Extra Requirements */}
                  {selectedTier.extraRequirements.length > 0 && (
                    <div className="rounded-md bg-muted/50 p-4 space-y-3">
                      <div className="flex items-center gap-2 text-sm font-medium">
                        <ClipboardList className="h-4 w-4 text-primary" />
                        {translate("wallet.users.extraRequirements")}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {translate("wallet.users.extraRequirementsDesc")}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {selectedTier.extraRequirements.map((req) => (
                          <Badge
                            key={req.id}
                            variant="secondary"
                            className="text-xs"
                          >
                            {req.form?.name || req.formId}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-lg border border-dashed bg-muted/30 p-5 flex flex-col items-center justify-center text-center space-y-2 min-h-[200px]">
                  <AlertTriangle className="h-8 w-8 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">
                    {translate("wallet.users.selectTierDesc")}
                  </p>
                </div>
              )}
            </div>

            {/* Auto-approve KYC */}
            <div className="flex items-start gap-3 rounded-lg border p-4">
              <Checkbox
                id="autoApproveKyc"
                checked={autoApproveKyc}
                onCheckedChange={(checked) =>
                  setAutoApproveKyc(checked === true)
                }
                className="mt-0.5"
              />
              <div className="space-y-1 leading-none">
                <Label
                  htmlFor="autoApproveKyc"
                  className="font-medium cursor-pointer"
                >
                  {translate("wallet.users.autoApproveKyc")}
                </Label>
                <p className="text-sm text-muted-foreground">
                  {translate("wallet.users.autoApproveKycDesc")}
                </p>
              </div>
            </div>

            {/* Temp Password Banner */}
            {createdUser && (
              <div className="rounded-lg border border-primary bg-primary/10 p-5 space-y-4">
                <div className="flex items-center gap-2 text-primary">
                  <UserPlus className="h-5 w-5" />
                  <p className="font-semibold">
                    {translate("wallet.users.createSuccess")}
                  </p>
                </div>
                <div className="rounded-md bg-card border p-4">
                  <p className="text-sm text-muted-foreground mb-2">
                    {translate("wallet.users.tempPasswordMessage").replace(
                      "{password}",
                      createdUser.tempPassword
                    )}
                  </p>
                  <p className="text-2xl font-mono font-bold tracking-widest text-foreground">
                    {createdUser.tempPassword}
                  </p>
                </div>
                <p className="text-xs text-muted-foreground">
                  {translate("wallet.users.passwordWarning")}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      navigator.clipboard.writeText(createdUser.tempPassword);
                      toast.success(translate("common.messages.copiedToClipboard"));
                    }}
                  >
                    {translate("wallet.users.copyPassword")}
                  </Button>
                  <Button type="button" variant="default" size="sm" asChild>
                    <Link href={`/wallet/users/${createdUser.id}`}>
                      {translate("wallet.users.viewUser")}
                    </Link>
                  </Button>
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="flex flex-wrap gap-3 pt-2">
              <Button
                type="submit"
                disabled={loading || !!createdUser}
              >
                {loading && (
                  <Loader2 size={16} className="mr-2 animate-spin" />
                )}
                {translate("common.actions.create")}
              </Button>
              <Button type="button" variant="outline" asChild>
                <Link href="/wallet/users">
                  {translate("common.actions.cancel")}
                </Link>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
