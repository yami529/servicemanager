"use client";

import { useState } from "react";
import { useQuery, useMutation, gql } from "@apollo/client";
import { Phone, Mail, MessageCircle, Save, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FdhActionButton } from "@/components/ui/fdh-action-button";
import { useRouter } from "next/navigation";

const GET_CONTACT_INFORMATION = gql`
  query GetContactInformation {
    contactInformation {
      id
      supportPhone
      supportEmail
      whatsappNumber
      updatedAt
    }
  }
`;

const UPDATE_CONTACT_INFORMATION = gql`
  mutation UpdateContactInformation($input: UpdateContactInformationInput!) {
    updateContactInformation(input: $input) {
      id
      supportPhone
      supportEmail
      whatsappNumber
      updatedAt
    }
  }
`;

interface ContactInformation {
  id: string;
  supportPhone: string;
  supportEmail: string;
  whatsappNumber: string | null;
  updatedAt: string;
}

export default function ContactInformationPage() {
  const router = useRouter();
  const [supportPhone, setSupportPhone] = useState("");
  const [supportEmail, setSupportEmail] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");

  const { data, loading, error, refetch } = useQuery<{ contactInformation: ContactInformation | null }>(
    GET_CONTACT_INFORMATION,
    {
      onCompleted: (data) => {
        if (data.contactInformation) {
          setSupportPhone(data.contactInformation.supportPhone);
          setSupportEmail(data.contactInformation.supportEmail);
          setWhatsappNumber(data.contactInformation.whatsappNumber ?? "");
        }
      },
    }
  );

  const [updateContactInformation, { loading: updating }] = useMutation(UPDATE_CONTACT_INFORMATION, {
    onCompleted: () => {
      toast.success("Contact information updated successfully");
      refetch();
    },
    onError: (err) => {
      const extensions = err.graphQLErrors?.[0]?.extensions;
      if (extensions?.code === "APPROVAL_REQUIRED") {
        toast.success("Submitted for approval", {
          description: "This change requires approval before it takes effect.",
        });
        router.push("/administration/approvals");
      } else {
        toast.error(err.message);
      }
    },
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateContactInformation({
      variables: {
        input: {
          supportPhone,
          supportEmail,
          whatsappNumber: whatsappNumber || null,
        },
      },
    });
  };

  return (
    <div className="container mx-auto py-10">
      <div className="flex items-center justify-between mb-8">
        <h1 className="text-3xl font-bold">Contact Information</h1>
        <Button
          variant="outline"
          size="sm"
          onClick={() => refetch()}
          disabled={loading}
          className="h-9 px-3"
        >
          <RefreshCw className={`w-4 h-4 mr-2 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      <div className="grid gap-6 max-w-2xl">
        <Card>
          <CardHeader>
            <CardTitle>Support Contact Details</CardTitle>
            <CardDescription>
              Configure the contact details displayed to mobile app users in error messages and the support section.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="space-y-2">
                <Label htmlFor="supportPhone" className="flex items-center gap-2">
                  <Phone className="h-4 w-4 text-fdh-orange" />
                  Support Phone Number
                </Label>
                <Input
                  id="supportPhone"
                  type="tel"
                  value={supportPhone}
                  onChange={(e) => setSupportPhone(e.target.value)}
                  placeholder="e.g. +265 1 820 000"
                  required
                />
                <p className="text-xs text-muted-foreground">
                  This number is shown to users when they encounter errors that require support assistance.
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="supportEmail" className="flex items-center gap-2">
                  <Mail className="h-4 w-4 text-fdh-orange" />
                  Support Email
                </Label>
                <Input
                  id="supportEmail"
                  type="email"
                  value={supportEmail}
                  onChange={(e) => setSupportEmail(e.target.value)}
                  placeholder="e.g. support@fdh.co.mw"
                  required
                />
                <p className="text-xs text-muted-foreground">
                  This email is shown to users for non-urgent support inquiries.
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="whatsappNumber" className="flex items-center gap-2">
                  <MessageCircle className="h-4 w-4 text-fdh-orange" />
                  WhatsApp Number (Optional)
                </Label>
                <Input
                  id="whatsappNumber"
                  type="tel"
                  value={whatsappNumber}
                  onChange={(e) => setWhatsappNumber(e.target.value)}
                  placeholder="e.g. +265 880 123 456"
                />
                <p className="text-xs text-muted-foreground">
                  If provided, users can tap to open WhatsApp chat directly from the app.
                </p>
              </div>

              <div className="flex items-center gap-4 pt-2">
                <FdhActionButton
                  variant="submit"
                  type="submit"
                  disabled={updating || loading}
                >
                  <Save className="w-4 h-4 mr-2" />
                  {updating ? "Saving..." : "Save Changes"}
                </FdhActionButton>

                {data?.contactInformation?.updatedAt && (
                  <span className="text-sm text-muted-foreground">
                    Last updated: {new Date(data.contactInformation.updatedAt).toLocaleString()}
                  </span>
                )}
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
