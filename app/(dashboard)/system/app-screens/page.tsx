"use client";

import { gql, useQuery, useMutation } from "@apollo/client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { TablePageCard } from "@/components/ui/table-page-card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/components/providers/i18n-provider";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { 
  Search, Plus,
  Home, Send, CreditCard, LayoutDashboard, User, Settings,
  Smartphone, Briefcase, TrendingUp, Bell, Target, Wallet,
  FileText, Lock, Phone, MapPin, Store, File, Lightbulb
} from "lucide-react";
import Link from "next/link";
import { RowActionsMenu } from "@/components/ui/row-actions-menu";
import { useRouter } from "next/navigation";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table";

const APP_SCREENS_QUERY = gql`
  query AppScreens($context: MobileUserContext, $page: Int, $limit: Int) {
    appScreens(context: $context, page: $page, limit: $limit) {
      screens {
        id
        name
        context
        icon
        order
        isActive
        isTesting
        createdAt
        updatedAt
      }
      total
    }
  }
`;

const TOGGLE_ACTIVE = gql`
  mutation UpdateAppScreen($id: ID!, $input: UpdateAppScreenInput!) {
    updateAppScreen(id: $id, input: $input) {
      id
      isActive
    }
  }
`;

const TOGGLE_TESTING = gql`
  mutation UpdateAppScreen($id: ID!, $input: UpdateAppScreenInput!) {
    updateAppScreen(id: $id, input: $input) {
      id
      isTesting
    }
  }
`;

const DELETE_SCREEN = gql`
  mutation DeleteAppScreen($id: ID!) {
    deleteAppScreen(id: $id)
  }
`;

const CREATE_SCREEN = gql`
  mutation CreateAppScreen($input: CreateAppScreenInput!) {
    createAppScreen(input: $input) {
      id
      name
      context
      icon
      order
      isActive
      isTesting
    }
  }
`;

const UPDATE_SCREEN = gql`
  mutation UpdateAppScreen($id: ID!, $input: UpdateAppScreenInput!) {
    updateAppScreen(id: $id, input: $input) {
      id
      name
      icon
      order
      isActive
      isTesting
    }
  }
`;

const REORDER_SCREENS = gql`
  mutation ReorderAppScreens($context: MobileUserContext!, $screenIds: [ID!]!) {
    reorderAppScreens(context: $context, screenIds: $screenIds) {
      id
      name
      order
    }
  }
`;

// Icon mapping
const iconMap: Record<string, any> = {
  Home, Send, CreditCard, LayoutDashboard, User, Settings,
  Smartphone, Briefcase, TrendingUp, Bell, Target, Wallet,
  FileText, Lock, Phone, MapPin, Store, File, Lightbulb, Search
};

// Icon renderer component
const IconRenderer = ({ iconName, className = "h-5 w-5" }: { iconName: string, className?: string }) => {
  const IconComponent = iconMap[iconName];
  if (!IconComponent) return <span className={className}>{iconName}</span>;
  return <IconComponent className={className} />;
};

const CONTEXTS = [
  { value: "MOBILE_BANKING", label: "Mobile Banking", icon: "Smartphone" },
  { value: "WALLET", label: "Wallet", icon: "Wallet" },
  { value: "VILLAGE_BANKING", label: "Village Banking", icon: "MapPin" },
  { value: "AGENT", label: "Agent", icon: "User" },
  { value: "MERCHANT", label: "Merchant", icon: "Store" },
];

const ICONS = [
  { value: "Home", label: "Home" },
  { value: "Send", label: "Money Transfer" },
  { value: "CreditCard", label: "Card" },
  { value: "LayoutDashboard", label: "Dashboard" },
  { value: "User", label: "Profile" },
  { value: "Settings", label: "Settings" },
  { value: "Smartphone", label: "Mobile" },
  { value: "Briefcase", label: "Business" },
  { value: "TrendingUp", label: "Analytics" },
  { value: "Bell", label: "Notifications" },
  { value: "Target", label: "Goals" },
  { value: "Wallet", label: "Wallet" },
  { value: "FileText", label: "Forms" },
  { value: "Lock", label: "Security" },
  { value: "Phone", label: "Support" },
  { value: "MapPin", label: "Village" },
  { value: "Store", label: "Store" },
  { value: "File", label: "Document" },
  { value: "Lightbulb", label: "Idea" },
  { value: "Search", label: "Search" },
];

export default function AppScreensPage() {
  const { translate } = useI18n();
  const router = useRouter();
  const [searchTerm, setSearchTerm] = useState("");
  const [activeContext, setActiveContext] = useState<string>("MOBILE_BANKING");

  // Dialog states
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingScreen, setEditingScreen] = useState<any>(null);

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<
    { id: string; name: string } | null
  >(null);

  // Form states
  const [formData, setFormData] = useState({
    name: "",
    icon: "",
    isActive: true,
    isTesting: false,
  });

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const { data, loading, error, refetch } = useQuery(APP_SCREENS_QUERY, {
    variables: {
      context: activeContext,
      page: 1,
      limit: 100,
    },
  });

  const [deleteScreen] = useMutation(DELETE_SCREEN, {
    onCompleted: () => refetch(),
  });

  const [toggleActive] = useMutation(TOGGLE_ACTIVE, {
    onCompleted: () => refetch(),
  });

  const [toggleTesting] = useMutation(TOGGLE_TESTING, {
    onCompleted: () => refetch(),
  });

  const [createScreen, { loading: creating }] = useMutation(CREATE_SCREEN, {
    onCompleted: () => {
      refetch();
      setCreateDialogOpen(false);
      resetForm();
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  const [updateScreen, { loading: updating }] = useMutation(UPDATE_SCREEN, {
    onCompleted: () => {
      refetch();
      setEditDialogOpen(false);
      setEditingScreen(null);
      resetForm();
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  const [reorderScreens] = useMutation(REORDER_SCREENS, {
    onError: (error) => {
      toast.error("Failed to reorder: " + error.message);
      refetch(); // Revert on error
    },
  });

  const screens = data?.appScreens?.screens || [];
  const total = data?.appScreens?.total || 0;

  const filteredScreens = screens.filter(
    (screen: any) =>
      screen.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleDelete = (id: string, name: string) => {
    setDeleteTarget({ id, name });
    setDeleteDialogOpen(true);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteScreen({ variables: { id: deleteTarget.id } });
      setDeleteDialogOpen(false);
      setDeleteTarget(null);
    } catch (e: any) {
      toast.error(e?.message || "Failed to delete screen");
    }
  };

  const handleToggleActive = async (id: string, currentValue: boolean) => {
    await toggleActive({
      variables: {
        id,
        input: { isActive: !currentValue },
      },
    });
  };

  const handleToggleTesting = async (id: string, currentValue: boolean) => {
    await toggleTesting({
      variables: {
        id,
        input: { isTesting: !currentValue },
      },
    });
  };

  const resetForm = () => {
    setFormData({
      name: "",
      icon: "",
      isActive: true,
      isTesting: false,
    });
  };

  const handleCreateOpen = () => {
    resetForm();
    setCreateDialogOpen(true);
  };

  const handleEditOpen = (screen: any) => {
    setEditingScreen(screen);
    setFormData({
      name: screen.name,
      icon: screen.icon,
      isActive: screen.isActive,
      isTesting: screen.isTesting,
    });
    setEditDialogOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const maxOrder = screens.reduce((max: number, s: any) => Math.max(max, s.order ?? 0), 0);
    await createScreen({
      variables: {
        input: {
          ...formData,
          context: activeContext,
          order: maxOrder + 1,
        },
      },
    });
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateScreen({
      variables: {
        id: editingScreen.id,
        input: formData,
      },
    });
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;

    if (!over || active.id === over.id) {
      return;
    }

    const oldIndex = filteredScreens.findIndex((s: any) => s.id === active.id);
    const newIndex = filteredScreens.findIndex((s: any) => s.id === over.id);

    const reorderedScreens = arrayMove(filteredScreens, oldIndex, newIndex);

    await reorderScreens({
      variables: {
        context: activeContext,
        screenIds: reorderedScreens.map((s: any) => s.id),
      },
    });

    refetch();
  };

  const columns = [
    {
      id: "icon",
      header: translate("common.table.columns.icon"),
      accessor: (screen: any) => (
        <div className="flex justify-center">
          <IconRenderer iconName={screen.icon} className="h-6 w-6" />
        </div>
      ),
      alignCenter: true,
    },
    {
      id: "name",
      header: translate("common.table.columns.name"),
      accessor: (screen: any) => <p className="font-medium">{screen.name}</p>,
    },
    {
      id: "active",
      header: translate("common.table.columns.active"),
      accessor: (screen: any) => (
        <div className="flex justify-center">
          <Switch
            checked={screen.isActive}
            onCheckedChange={() => handleToggleActive(screen.id, screen.isActive)}
          />
        </div>
      ),
      alignCenter: true,
    },
    {
      id: "testing",
      header: translate("common.table.columns.testing"),
      accessor: (screen: any) => (
        <div className="flex justify-center">
          <Switch
            checked={screen.isTesting}
            onCheckedChange={() => handleToggleTesting(screen.id, screen.isTesting)}
          />
        </div>
      ),
      alignCenter: true,
    },
    {
      id: "actions",
      header: translate("common.table.columns.actions"),
      accessor: (screen: any) => (
        <RowActionsMenu actions={[
          { label: "Details", onClick: () => router.push(`/system/app-screens/${screen.id}`) },
          { label: "Edit", onClick: () => handleEditOpen(screen) },
          { label: "Delete", onClick: () => handleDelete(screen.id, screen.name) },
        ]} />
      ),
      alignCenter: true,
    },
  ];

  return (
    <>
      <TablePageCard
        title="App Management"
        controls={
          <div className="flex items-center gap-2">
            <Button
              asChild
              variant="outline"
              size="sm"
              className="w-full sm:w-auto"
            >
              <Link href="/system/app-screens/preview">
                <Smartphone className="h-4 w-4 mr-2" />
                Preview
              </Link>
            </Button>
            <Button
              onClick={handleCreateOpen}
              size="sm"
              className="w-full sm:w-auto"
            >
              <Plus className="h-4 w-4 mr-2" />
              {`${translate("common.actions.new")} ${translate("common.entities.screen")}`}
            </Button>
          </div>
        }
        error={error?.message}
      >
          <Tabs
            value={activeContext}
            onValueChange={setActiveContext}
            className="w-full"
          >
            <TabsList className="grid w-full grid-cols-5 mb-4">
              {CONTEXTS.map((context) => (
                <TabsTrigger key={context.value} value={context.value}>
                  <IconRenderer iconName={context.icon} className="h-4 w-4 mr-2" />
                  {context.label}
                </TabsTrigger>
              ))}
            </TabsList>

            {CONTEXTS.map((context) => (
              <TabsContent key={context.value} value={context.value}>
                {/* Search */}
                <div className="flex gap-4 mb-6">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Search screens by name..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="pl-10"
                    />
                  </div>
                </div>

                {/* Empty State */}
                {filteredScreens.length === 0 && (
                  <div className="text-center py-12">
                    <IconRenderer iconName={context.icon} className="h-16 w-16 mx-auto mb-4 text-muted-foreground" />
                    <div className="text-muted-foreground mb-4">
                      {searchTerm
                        ? "No screens found matching your search"
                        : `No screens defined for ${context.label} yet`}
                    </div>
                    {!searchTerm && (
                      <Link href="/system/app-screens/new">
                        <Button className="w-full sm:w-auto">
                          <Plus className="h-4 w-4 mr-2" />
                          {`${translate("common.actions.createFirst")} ${translate("common.entities.screen")}`}
                        </Button>
                      </Link>
                    )}
                  </div>
                )}

                {/* Screens Table */}
                {filteredScreens.length > 0 && (
                  <div className="border rounded-lg">
                    <DndContext
                      sensors={sensors}
                      collisionDetection={closestCenter}
                      onDragEnd={handleDragEnd}
                    >
                      <DataTable
                        data={screens}
                        columns={columns}
                        filterFn={(screen: any, query: string) =>
                          screen.name.toLowerCase().includes(query)
                        }
                        search={searchTerm}
                        hideSearch={true}
                        showRowNumbers={true}
                        pageSize={100}
                        sortable={{
                          ids: filteredScreens.map((s: any) => s.id),
                          onDragEnd: handleDragEnd,
                          rowId: (row: any) => row.id,
                        }}
                      />
                    </DndContext>
                  </div>
                )}

                {/* Results Summary */}
                {filteredScreens.length > 0 && (
                  <div className="mt-4 text-sm text-muted-foreground">
                    Showing {filteredScreens.length} of {total} screens for{" "}
                    {context.label}
                  </div>
                )}
              </TabsContent>
            ))}
          </Tabs>
      </TablePageCard>

      {/* Create Dialog */}
      <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
        <DialogContent>
          <form onSubmit={handleCreateSubmit}>
            <DialogHeader>
              <DialogTitle>Create New Screen</DialogTitle>
              <DialogDescription>
                Add a new screen for {CONTEXTS.find(c => c.value === activeContext)?.label}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label htmlFor="name">Screen Name *</Label>
                <Input
                  id="name"
                  value={formData.name}
                  onChange={(e) =>
                    setFormData({ ...formData, name: e.target.value })
                  }
                  placeholder="e.g., Home, Transfer, Profile"
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="icon">Icon *</Label>
                <Select
                  value={formData.icon}
                  onValueChange={(value) =>
                    setFormData({ ...formData, icon: value })
                  }
                  required
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select an icon" />
                  </SelectTrigger>
                  <SelectContent>
                    {ICONS.map((icon) => (
                      <SelectItem key={icon.value} value={icon.value}>
                        <span className="flex items-center gap-2">
                          <IconRenderer iconName={icon.value} className="h-4 w-4" />
                          {icon.label}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center space-x-2">
                <Switch
                  id="isActive"
                  checked={formData.isActive}
                  onCheckedChange={(checked) =>
                    setFormData({ ...formData, isActive: checked })
                  }
                />
                <Label htmlFor="isActive" className="cursor-pointer">
                  Active (visible to users)
                </Label>
              </div>

              <div className="flex items-center space-x-2">
                <Switch
                  id="isTesting"
                  checked={formData.isTesting}
                  onCheckedChange={(checked) =>
                    setFormData({ ...formData, isTesting: checked })
                  }
                />
                <Label htmlFor="isTesting" className="cursor-pointer">
                  Testing Mode
                </Label>
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateDialogOpen(false)}
                disabled={creating}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={creating || !formData.name || !formData.icon}>
                {creating ? "Creating..." : "Create Screen"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent>
          <form onSubmit={handleEditSubmit}>
            <DialogHeader>
              <DialogTitle>Edit Screen</DialogTitle>
              <DialogDescription>
                Update screen details for {editingScreen?.name}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label htmlFor="edit-name">Screen Name *</Label>
                <Input
                  id="edit-name"
                  value={formData.name}
                  onChange={(e) =>
                    setFormData({ ...formData, name: e.target.value })
                  }
                  placeholder="e.g., Home, Transfer, Profile"
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="edit-icon">Icon *</Label>
                <Select
                  value={formData.icon}
                  onValueChange={(value) =>
                    setFormData({ ...formData, icon: value })
                  }
                  required
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select an icon" />
                  </SelectTrigger>
                  <SelectContent>
                    {ICONS.map((icon) => (
                      <SelectItem key={icon.value} value={icon.value}>
                        <span className="flex items-center gap-2">
                          <IconRenderer iconName={icon.value} className="h-4 w-4" />
                          {icon.label}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center space-x-2">
                <Switch
                  id="edit-isActive"
                  checked={formData.isActive}
                  onCheckedChange={(checked) =>
                    setFormData({ ...formData, isActive: checked })
                  }
                />
                <Label htmlFor="edit-isActive" className="cursor-pointer">
                  Active (visible to users)
                </Label>
              </div>

              <div className="flex items-center space-x-2">
                <Switch
                  id="edit-isTesting"
                  checked={formData.isTesting}
                  onCheckedChange={(checked) =>
                    setFormData({ ...formData, isTesting: checked })
                  }
                />
                <Label htmlFor="edit-isTesting" className="cursor-pointer">
                  Testing Mode
                </Label>
              </div>

              <div className="p-3 bg-muted rounded-md">
                <p className="text-sm text-muted-foreground">
                  <strong>Context:</strong> {editingScreen?.context}
                  <br />
                  <span className="text-xs">Context cannot be changed</span>
                </p>
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditDialogOpen(false)}
                disabled={updating}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={updating || !formData.name || !formData.icon}>
                {updating ? "Saving..." : "Save Changes"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{translate("common.actions.delete")}</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget
                ? `Are you sure you want to delete "${deleteTarget.name}"? This action cannot be undone.`
                : "Are you sure you want to delete this screen? This action cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDeleteTarget(null)}>
              {translate("common.actions.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={confirmDelete}
            >
              {translate("common.actions.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
