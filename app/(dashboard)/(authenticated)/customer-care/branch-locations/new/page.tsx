"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { gql, useMutation } from "@apollo/client";
import { ArrowLeft, Save, Loader2, MapPin, Globe } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { toast } from "sonner";
import { useI18n } from "@/components/providers/i18n-provider";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { FdhActionButton } from "@/components/ui/fdh-action-button";

// Dynamically import map component to avoid SSR issues with Leaflet
const LocationMap = dynamic(() => import("../[id]/location-map"), {
    ssr: false,
    loading: () => (
        <div className="h-[400px] bg-muted rounded-lg flex items-center justify-center">
            <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
        </div>
    ),
});

const CREATE_BRANCH_LOCATION = gql`
  mutation CreateBranchLocation($input: CreateBranchLocationInput!) {
    createBranchLocation(input: $input) {
      id
      branchCode
      name
      type
      latitude
      longitude
      address
      isActive
    }
  }
`;

export default function NewBranchLocationPage() {
    const router = useRouter();
    const { translate } = useI18n();

    const [branchCode, setBranchCode] = React.useState("");
    const [name, setName] = React.useState("");
    const [type, setType] = React.useState<"BRANCH" | "ATM" | "BRANCH_AND_ATM">("BRANCH");
    const [latitude, setLatitude] = React.useState(0);
    const [longitude, setLongitude] = React.useState(0);
    const [address, setAddress] = React.useState("");

    const [createBranchLocation, { loading: saving }] = useMutation(CREATE_BRANCH_LOCATION, {
        onCompleted: () => {
            toast.success(translate("common.toasts.saveSuccess") || "Branch location created successfully");
            router.push("/customer-care/branch-locations");
        },
        onError: (err) => {
            toast.error(`${translate("common.toasts.saveFailed") || "Failed to create"}: ${err.message}`);
        },
    });

    const handleMapClick = React.useCallback((lat: number, lng: number) => {
        setLatitude(lat);
        setLongitude(lng);
    }, []);

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        if (!name.trim()) {
            toast.error("Branch name is required");
            return;
        }

        if (latitude === 0 && longitude === 0) {
            toast.error("Please select a location on the map");
            return;
        }

        createBranchLocation({
            variables: {
                input: {
                    branchCode: branchCode.trim() || null,
                    name: name.trim(),
                    type,
                    latitude,
                    longitude,
                    address: address.trim() || null,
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
                        onClick={() => router.push("/customer-care/branch-locations")}
                        className="h-10 w-10 text-muted-foreground hover:text-foreground"
                    >
                        <ArrowLeft className="w-5 h-5" />
                    </Button>
                    <div className="flex flex-col gap-1">
                        <h1 className="text-3xl font-bold tracking-tight">
                            {translate("common.actions.add")} Branch Location
                        </h1>
                        <p className="text-muted-foreground">
                            Specify branch details and pinpoint its exact location on the map.
                        </p>
                    </div>
                </div>

                <form onSubmit={handleSubmit} className="grid gap-6 lg:grid-cols-2">
                    <div className="space-y-6">
                        <Card className="border-none shadow-sm">
                            <CardHeader>
                                <CardTitle className="text-lg font-semibold flex items-center gap-2">
                                    <MapPin className="w-5 h-5 text-[#f59e0b]" />
                                    Identity & Address
                                </CardTitle>
                                <CardDescription>
                                    Define the official name and street address of the branch.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-5">
                                <div className="space-y-2">
                                    <Label htmlFor="branchCode" className="text-sm font-medium">Branch Code</Label>
                                    <Input
                                        id="branchCode"
                                        placeholder="e.g., BLT001"
                                        value={branchCode}
                                        onChange={(e) => setBranchCode(e.target.value)}
                                        className="h-10 font-mono"
                                    />
                                </div>

                                <div className="space-y-2">
                                    <Label htmlFor="type" className="text-sm font-medium">
                                        {translate("common.table.columns.type")} <span className="text-destructive">*</span>
                                    </Label>
                                    <Select value={type} onValueChange={(v: any) => setType(v)}>
                                        <SelectTrigger id="type" className="h-10">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="BRANCH">{translate("common.status.branch")}</SelectItem>
                                            <SelectItem value="ATM">{translate("common.status.atm")}</SelectItem>
                                            <SelectItem value="BRANCH_AND_ATM">Branch &amp; ATM</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>

                                <div className="space-y-2">
                                    <Label htmlFor="name" className="text-sm font-medium">
                                        Location Name <span className="text-destructive">*</span>
                                    </Label>
                                    <Input
                                        id="name"
                                        placeholder={type === "ATM" ? "e.g., ATM - Chichiri Mall" : type === "BRANCH_AND_ATM" ? "e.g., FDH Main Branch & ATM - Blantyre" : "e.g., FDH Main Branch - Blantyre"}
                                        value={name}
                                        onChange={(e) => setName(e.target.value)}
                                        className="h-10"
                                        required
                                    />
                                </div>

                                <div className="space-y-2">
                                    <Label htmlFor="address" className="text-sm font-medium">Street Address</Label>
                                    <Textarea
                                        id="address"
                                        placeholder="Enter the full physical address..."
                                        value={address}
                                        onChange={(e) => setAddress(e.target.value)}
                                        rows={4}
                                        className="resize-none"
                                    />
                                </div>

                                <div className="grid grid-cols-2 gap-4 pt-2 border-t mt-4">
                                    <div className="space-y-2">
                                        <Label htmlFor="latitude" className="text-xs uppercase tracking-wider text-muted-foreground">Latitude</Label>
                                        <Input
                                            id="latitude"
                                            type="number"
                                            step="any"
                                            value={latitude === 0 ? "" : latitude}
                                            placeholder="Enter latitude or select on map"
                                            onChange={(e) => setLatitude(parseFloat(e.target.value) || 0)}
                                            className="h-9 text-xs font-mono"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="longitude" className="text-xs uppercase tracking-wider text-muted-foreground">Longitude</Label>
                                        <Input
                                            id="longitude"
                                            type="number"
                                            step="any"
                                            value={longitude === 0 ? "" : longitude}
                                            placeholder="Enter longitude or select on map"
                                            onChange={(e) => setLongitude(parseFloat(e.target.value) || 0)}
                                            className="h-9 text-xs font-mono"
                                        />
                                    </div>
                                </div>
                            </CardContent>
                        </Card>

                        <div className="flex items-center gap-3">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => router.push("/customer-care/branch-locations")}
                                className="flex-1 h-10"
                            >
                                {translate("common.actions.cancel")}
                            </Button>
                            <FdhActionButton
                                variant="submit"
                                type="submit"
                                disabled={saving}
                                className="flex-1 h-10"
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
                    </div>

                    <Card className="border-none shadow-sm h-fit">
                        <CardHeader>
                            <CardTitle className="text-lg font-semibold flex items-center gap-2">
                                <Globe className="w-5 h-5 text-[#f59e0b]" />
                                Location Selection
                            </CardTitle>
                            <CardDescription>
                                Click anywhere on the map to set the physical coordinates.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <div className="rounded-lg overflow-hidden border shadow-inner">
                                <LocationMap
                                    latitude={latitude}
                                    longitude={longitude}
                                    onLocationSelect={handleMapClick}
                                />
                            </div>
                            <div className="mt-4 text-xs text-muted-foreground italic flex items-start gap-2 bg-blue-50 p-3 rounded-md border border-blue-100">
                                <div className="mt-0.5">💡</div>
                                Precise coordinates help customers find the branch easily in the mobile application.
                            </div>
                        </CardContent>
                    </Card>
                </form>
            </div>
        </div>
    );
}
