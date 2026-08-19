"use client";

import * as React from "react";
import { useRouter, useParams } from "next/navigation";
import dynamic from "next/dynamic";
import { gql, useQuery } from "@apollo/client";
import { useApprovalMutation } from "@/hooks/use-approval-mutation";
import { ArrowLeft, Save, Loader2, MapPin, Globe, RefreshCcw, AlertTriangle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

// Dynamically import map component to avoid SSR issues with Leaflet
const LocationMap = dynamic(() => import("./location-map"), {
    ssr: false,
    loading: () => (
        <div className="h-[400px] bg-muted rounded-lg flex items-center justify-center">
            <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
        </div>
    ),
});

interface BranchLocation {
    id: string;
    branchCode: string | null;
    name: string;
    type: "BRANCH" | "ATM" | "BRANCH_AND_ATM";
    latitude: number;
    longitude: number;
    address: string | null;
    isActive: boolean;
    admins?: {
        id: string;
        name: string | null;
        email: string;
    }[];
}

interface AdminUserOption {
    id: string;
    name: string | null;
    email: string;
    isActive: boolean;
}

const GET_BRANCH_LOCATION = gql`
  query GetBranchLocation($id: ID!) {
    branchLocation(id: $id) {
      id
      branchCode
      name
      type
      latitude
      longitude
      address
      isActive
      admins {
        id
        name
        email
      }
    }
  }
`;

const UPDATE_BRANCH_LOCATION = gql`
  mutation UpdateBranchLocation($id: ID!, $input: UpdateBranchLocationInput!) {
    updateBranchLocation(id: $id, input: $input) {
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

const ADMIN_USERS_QUERY = gql`
  query GetAdminWebUsersForBranch($page: Int, $pageSize: Int) {
    adminWebUsers(page: $page, pageSize: $pageSize) {
      data {
        id
        name
        email
        isActive
      }
    }
  }
`;

const ADD_USER_TO_BRANCH_MUTATION = gql`
  mutation AddUserToBranch($branchId: ID!, $userId: ID!) {
    addUserToBranch(branchId: $branchId, userId: $userId) {
      id
      admins {
        id
        name
        email
      }
    }
  }
`;

export default function EditBranchLocationPage() {
    const router = useRouter();
    const params = useParams();
    const { translate } = useI18n();
    const id = params.id as string;

    const [branchCode, setBranchCode] = React.useState("");
    const [name, setName] = React.useState("");
    const [type, setType] = React.useState<"BRANCH" | "ATM" | "BRANCH_AND_ATM">("BRANCH");
    const [latitude, setLatitude] = React.useState(0);
    const [longitude, setLongitude] = React.useState(0);
    const [address, setAddress] = React.useState("");
    const [isActive, setIsActive] = React.useState(true);
    const [initialized, setInitialized] = React.useState(false);
    const [addUserDialogOpen, setAddUserDialogOpen] = React.useState(false);
    const [selectedUserId, setSelectedUserId] = React.useState<string>("");
    const [addingUser, setAddingUser] = React.useState(false);

    const { data, loading, error, refetch } = useQuery<{ branchLocation: BranchLocation }>(
        GET_BRANCH_LOCATION,
        { variables: { id }, skip: !id }
    );

    const [updateBranchLocation, { loading: saving }] = useApprovalMutation(UPDATE_BRANCH_LOCATION, {
        checkSuccess: (data) => !!data?.updateBranchLocation?.id,
        successMessage: "common.toasts.saveSuccess",
        onSuccess: () => {
            router.push("/customer-care/branch-locations");
        },
    });

    const { data: adminUsersData } = useQuery(ADMIN_USERS_QUERY, {
        variables: { page: 1, pageSize: 200 },
        skip: !addUserDialogOpen,
    });
    const adminUserOptions: AdminUserOption[] = (adminUsersData?.adminWebUsers?.data ?? [])
        .filter((u: AdminUserOption) => u.isActive)
        .filter((u: AdminUserOption) =>
            !data?.branchLocation?.admins?.some((a) => a.id === u.id)
        );

    const [addUserToBranch] = useApprovalMutation(ADD_USER_TO_BRANCH_MUTATION, {
        checkSuccess: (data) => !!data?.addUserToBranch?.id,
        successMessage: "common.messages.updatedSuccessfully",
        onSuccess: () => {
            setAddUserDialogOpen(false);
            setSelectedUserId("");
            refetch();
        },
        onApprovalRequired: () => {
            setAddUserDialogOpen(false);
            setSelectedUserId("");
        },
    });

    // Initialize form with fetched data
    React.useEffect(() => {
        if (data?.branchLocation && !initialized) {
            setBranchCode(data.branchLocation.branchCode ?? "");
            setName(data.branchLocation.name);
            setType(data.branchLocation.type);
            setLatitude(data.branchLocation.latitude);
            setLongitude(data.branchLocation.longitude);
            setAddress(data.branchLocation.address || "");
            setIsActive(data.branchLocation.isActive);
            setInitialized(true);
        }
    }, [data, initialized]);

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

        updateBranchLocation({
            variables: {
                id,
                input: {
                    branchCode: branchCode.trim() || null,
                    name: name.trim(),
                    type,
                    latitude,
                    longitude,
                    address: address.trim() || null,
                    isActive,
                },
            },
        });
    };

    const handleAddUserToBranch = async () => {
        if (!selectedUserId || !id) return;
        setAddingUser(true);
        try {
            await addUserToBranch({ variables: { branchId: id, userId: selectedUserId } });
        } catch {
            // Errors and approval routing handled by useApprovalMutation
        } finally {
            setAddingUser(false);
        }
    };

    if (loading) {
        return (
            <div className="min-h-screen bg-background flex items-center justify-center">
                <div className="flex flex-col items-center gap-4">
                    <Loader2 className="w-10 h-10 animate-spin text-[#f59e0b] opacity-50" />
                    <p className="text-sm text-muted-foreground animate-pulse">
                        Retrieving branch details...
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
                        <CardTitle className="text-red-900">Failed to Load Branch</CardTitle>
                        <CardDescription className="text-destructive opacity-80">
                            {error.message}
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="flex justify-center gap-3">
                        <Button variant="outline" onClick={() => router.back()} className="border-red-200 dark:border-red-800 text-red-800 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/30 dark:bg-red-900/30">
                            Go Back
                        </Button>
                        <Button onClick={() => refetch()} className="bg-red-600 hover:bg-red-700 text-white border-none">
                            <RefreshCcw className="w-4 h-4 mr-2" />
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
                        onClick={() => router.push("/customer-care/branch-locations")}
                        className="h-10 w-10 text-muted-foreground hover:text-foreground"
                    >
                        <ArrowLeft className="w-5 h-5" />
                    </Button>
                    <div className="flex flex-col gap-1">
                        <h1 className="text-3xl font-bold tracking-tight">
                            {translate("common.actions.edit")} Branch Location
                        </h1>
                        <p className="text-muted-foreground">
                            Modify branch identity, accessibility status, and precise map coordinates.
                        </p>
                    </div>
                </div>

                <form onSubmit={handleSubmit} className="grid gap-6 lg:grid-cols-2">
                    <div className="space-y-6">
                        <Card className="border-none shadow-sm">
                            <CardHeader>
                                <CardTitle className="text-lg font-semibold flex items-center gap-2">
                                    <MapPin className="w-5 h-5 text-[#f59e0b]" />
                                    Identity & Connectivity
                                </CardTitle>
                                <CardDescription>
                                    Update the branch profile and determine if it should be visible to users.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-6">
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

                                <div className="flex items-center justify-between p-4 bg-muted/30 rounded-lg border border-dashed">
                                    <div className="space-y-0.5">
                                        <Label htmlFor="isActive" className="text-sm font-medium">Publishing Status</Label>
                                        <p className="text-xs text-muted-foreground">
                                            Hidden branches won&apos;t appear in the mobile app finder.
                                        </p>
                                    </div>
                                    <Switch
                                        id="isActive"
                                        checked={isActive}
                                        onCheckedChange={setIsActive}
                                        className="data-[state=checked]:bg-green-500"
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
                                Map Positioning
                            </CardTitle>
                            <CardDescription>
                                Interactively reposition the branch pointer on the map below.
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
                            <div className="mt-4 p-3 bg-amber-50 rounded-md border border-amber-100 flex gap-2 items-start">
                                <MapPin className="w-4 h-4 text-[#f59e0b] mt-0.5 shrink-0" />
                                <p className="text-xs text-amber-900 leading-relaxed italic">
                                    Moving the pointer updates the latitude and longitude instantly. Ensure the pin sits precisely over the building for best accuracy.
                                </p>
                            </div>
                        </CardContent>
                    </Card>
                </form>

                {/* Assigned Admins
                    Note: removal of admins from a branch is managed from the Admin Users page
                    (Administration → Admin Users → Assign Branches). A removeUserFromBranch
                    mutation can be added here in a future iteration. */}
                <Card className="mt-6">
                    <CardHeader className="flex flex-row items-center justify-between">
                        <div>
                            <CardTitle>Assigned Admins</CardTitle>
                            <CardDescription>Admin users assigned to this branch location.</CardDescription>
                        </div>
                        <FdhActionButton
                            type="button"
                            variant="default"
                            size="sm"
                            onClick={() => setAddUserDialogOpen(true)}
                        >
                            Add User
                        </FdhActionButton>
                    </CardHeader>
                    <CardContent>
                        {(!data?.branchLocation?.admins || data.branchLocation.admins.length === 0) ? (
                            <p className="text-sm text-muted-foreground">No admin users assigned to this branch.</p>
                        ) : (
                            <div className="space-y-2">
                                {data.branchLocation.admins.map((admin) => (
                                    <div key={admin.id} className="flex items-center gap-3 p-2 rounded-md border border-border">
                                        <div>
                                            <p className="text-sm font-medium">{admin.name ?? "—"}</p>
                                            <p className="text-xs text-muted-foreground">{admin.email}</p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </CardContent>
                </Card>

                {/* Add User to Branch Dialog */}
                <Dialog open={addUserDialogOpen} onOpenChange={(open) => {
                    setAddUserDialogOpen(open);
                    if (!open) setSelectedUserId("");
                }}>
                    <DialogContent className="sm:max-w-md">
                        <DialogHeader>
                            <DialogTitle>Add Admin User to Branch</DialogTitle>
                            <DialogDescription>Select an admin user to assign to this branch.</DialogDescription>
                        </DialogHeader>
                        <div className="space-y-4 py-4">
                            <div className="space-y-2">
                                <Label htmlFor="select-user">Admin User</Label>
                                <Select value={selectedUserId} onValueChange={setSelectedUserId}>
                                    <SelectTrigger id="select-user">
                                        <SelectValue placeholder="Select a user..." />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {adminUserOptions.map((u) => (
                                            <SelectItem key={u.id} value={u.id}>
                                                {u.name ?? u.email} — {u.email}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                        <DialogFooter>
                            <FdhActionButton
                                variant="cancel"
                                onClick={() => { setAddUserDialogOpen(false); setSelectedUserId(""); }}
                                disabled={addingUser}
                            >
                                Cancel
                            </FdhActionButton>
                            <FdhActionButton
                                variant="submit"
                                onClick={handleAddUserToBranch}
                                disabled={addingUser || !selectedUserId}
                            >
                                {addingUser ? "Adding..." : "Add User"}
                            </FdhActionButton>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            </div>
        </div>
    );
}
