"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FdhActionButton } from "@/components/ui/fdh-action-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ArrowLeft, Save } from "lucide-react";
import { toast } from "sonner";
import Link from "next/link";
import { useI18n } from "@/components/providers/i18n-provider";

export default function NewClientPage() {
  const { translate } = useI18n();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    contactName: "",
    contactEmail: "",
    contactPhone: "",
    allowedIps: "",
    rateLimitPerMinute: "60",
    rateLimitPerHour: "1000",
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const response = await fetch("/api/admin/third-party/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...formData,
          allowedIps: formData.allowedIps
            ? formData.allowedIps.split(",").map((ip) => ip.trim())
            : [],
          rateLimitPerMinute: parseInt(formData.rateLimitPerMinute),
          rateLimitPerHour: parseInt(formData.rateLimitPerHour),
        }),
      });

      const result = await response.json();

      if (result.success) {
        toast.success(translate("thirdParty.clients.messages.createSuccess"));
        router.push(`/system/third-party/clients/${result.data.id}`);
      } else {
        toast.error(result.error || translate("thirdParty.clients.messages.createFailed"));
      }
    } catch (error) {
      console.error("Error creating client:", error);
      toast.error(translate("thirdParty.clients.messages.createFailed"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background px-4 py-6">
      <div className="max-w-2xl mx-auto">
        <div className="mb-6">
          <Link href="/system/third-party">
            <Button variant="ghost" size="sm" className="mb-4 text-muted-foreground">
              <ArrowLeft className="h-4 w-4 mr-2" />
              {translate("thirdParty.clientDetail.backToClients")}
            </Button>
          </Link>
          <h1 className="text-3xl font-bold">{translate("thirdParty.newClient.title")}</h1>
          <p className="text-muted-foreground mt-2">
            {translate("thirdParty.newClient.subtitle")}
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>{translate("thirdParty.newClient.clientInformation")}</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-6">
              {/* Basic Information */}
              <div className="space-y-4">
                <div>
                  <Label htmlFor="name">
                    {translate("thirdParty.newClient.fields.clientName")} <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="name"
                    placeholder={translate("thirdParty.newClient.placeholders.clientName")}
                    value={formData.name}
                    onChange={(e) =>
                      setFormData({ ...formData, name: e.target.value })
                    }
                    required
                  />
                </div>

                <div>
                  <Label htmlFor="description">{translate("thirdParty.newClient.fields.description")}</Label>
                  <Input
                    id="description"
                    placeholder={translate("thirdParty.newClient.placeholders.description")}
                    value={formData.description}
                    onChange={(e) =>
                      setFormData({ ...formData, description: e.target.value })
                    }
                  />
                </div>
              </div>

              {/* Contact Information */}
              <div className="border-t pt-4">
                <h3 className="text-lg font-medium mb-4">{translate("thirdParty.clientDetail.contactInformation")}</h3>
                <div className="space-y-4">
                  <div>
                    <Label htmlFor="contactName">{translate("thirdParty.newClient.fields.contactName")}</Label>
                    <Input
                      id="contactName"
                      placeholder={translate("thirdParty.newClient.placeholders.contactName")}
                      value={formData.contactName}
                      onChange={(e) =>
                        setFormData({ ...formData, contactName: e.target.value })
                      }
                    />
                  </div>

                  <div>
                    <Label htmlFor="contactEmail">{translate("thirdParty.newClient.fields.contactEmail")}</Label>
                    <Input
                      id="contactEmail"
                      type="email"
                      placeholder={translate("thirdParty.newClient.placeholders.contactEmail")}
                      value={formData.contactEmail}
                      onChange={(e) =>
                        setFormData({ ...formData, contactEmail: e.target.value })
                      }
                    />
                  </div>

                  <div>
                    <Label htmlFor="contactPhone">{translate("thirdParty.newClient.fields.contactPhone")}</Label>
                    <Input
                      id="contactPhone"
                      placeholder={translate("thirdParty.newClient.placeholders.contactPhone")}
                      value={formData.contactPhone}
                      onChange={(e) =>
                        setFormData({ ...formData, contactPhone: e.target.value })
                      }
                    />
                  </div>
                </div>
              </div>

              {/* Security Settings */}
              <div className="border-t pt-4">
                <h3 className="text-lg font-medium mb-4">{translate("thirdParty.clientDetail.securitySettings")}</h3>
                <div className="space-y-4">
                  <div>
                    <Label htmlFor="allowedIps">
                      {translate("thirdParty.newClient.fields.allowedIps")}
                    </Label>
                    <Input
                      id="allowedIps"
                      placeholder={translate("thirdParty.newClient.placeholders.allowedIps")}
                      value={formData.allowedIps}
                      onChange={(e) =>
                        setFormData({ ...formData, allowedIps: e.target.value })
                      }
                    />
                    <p className="text-sm text-muted-foreground mt-1">
                      {translate("thirdParty.newClient.fields.allowedIpsHint")}
                    </p>
                  </div>
                </div>
              </div>

              {/* Rate Limits */}
              <div className="border-t pt-4">
                <h3 className="text-lg font-medium mb-4">{translate("thirdParty.clientDetail.fields.rateLimits")}</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="rateLimitPerMinute">
                      {translate("thirdParty.newClient.fields.requestsPerMinute")}
                    </Label>
                    <Input
                      id="rateLimitPerMinute"
                      type="number"
                      min="1"
                      value={formData.rateLimitPerMinute}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          rateLimitPerMinute: e.target.value,
                        })
                      }
                      required
                    />
                  </div>

                  <div>
                    <Label htmlFor="rateLimitPerHour">{translate("thirdParty.newClient.fields.requestsPerHour")}</Label>
                    <Input
                      id="rateLimitPerHour"
                      type="number"
                      min="1"
                      value={formData.rateLimitPerHour}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          rateLimitPerHour: e.target.value,
                        })
                      }
                      required
                    />
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="flex gap-2 pt-4">
                <FdhActionButton
                  variant="submit"
                  type="submit"
                  disabled={loading}
                >
                  <Save className="h-4 w-4 mr-2" />
                  {loading
                    ? translate("common.state.creating")
                    : `${translate("common.actions.create")} ${translate("common.entities.client")}`}
                </FdhActionButton>
                <Link href="/system/third-party">
                  <Button type="button" variant="outline" disabled={loading}>
                    {translate("common.actions.cancel")}
                  </Button>
                </Link>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
