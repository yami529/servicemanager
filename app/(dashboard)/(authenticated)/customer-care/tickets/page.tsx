"use client";

import * as React from "react";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
    Search,
    Filter,
    Smartphone,
    Wallet
} from "lucide-react";
import { gql, useQuery, useSubscription } from "@apollo/client";

import { Button } from "@/components/ui/button";
import { FdhActionButton } from "@/components/ui/fdh-action-button";
import { Input } from "@/components/ui/input";
import { getCurrentMonthRange } from "@/lib/utils";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
    DropdownMenuCheckboxItem,
} from "@/components/ui/dropdown-menu";
import { DataTable, type DataTableColumn } from "@/components/data-table";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatusBadge } from "@/components/ui/status-badge";
import { TablePageCard } from "@/components/ui/table-page-card";

import { TicketStatus, TicketPriority, MobileUserContext } from "@/types/enums";

interface User {
    username: string;
    phoneNumber?: string;
    context: MobileUserContext;
}

interface Ticket {
    id: string;
    subject: string;
    status: TicketStatus;
    priority: TicketPriority;
    context: MobileUserContext;
    category: string;
    user?: User;
    unreadCount: number;
    updatedAt: string;
    createdAt: string;
    lastMessage?: string;
}

interface TicketsData {
    tickets: {
        tickets: Ticket[];
        total: number;
        page: number;
        pages: number;
    };
}

const GET_TICKETS = gql`
    query GetTickets($status: TicketStatus, $context: MobileUserContext, $search: String, $page: Int, $limit: Int) {
        tickets(status: $status, context: $context, search: $search, page: $page, limit: $limit) {
            tickets {
                id
                subject
                status
                priority
                context
                category
                unreadCount
                updatedAt
                createdAt
                lastMessage
                user {
                    username
                    phoneNumber
                    context
                }
            }
            total
            page
            pages
        }
    }
`;

export default function TicketsPage() {
    const router = useRouter();
    const [searchTerm, setSearchTerm] = React.useState("");
    const [statusFilter, setStatusFilter] = React.useState<string>("ALL");
    const [contextFilters, setContextFilters] = React.useState<Record<string, boolean>>({
        [MobileUserContext.MOBILE_BANKING]: true,
        [MobileUserContext.WALLET]: true,
    });

    const defaultRange = getCurrentMonthRange();
    const [dateFrom, setDateFrom] = useState(defaultRange.from);
    const [dateTo, setDateTo] = useState(defaultRange.to);

    // Prepare variables for query
    const statusVariable = statusFilter !== "ALL" ? statusFilter : undefined;
    // For simplicity, we just check if one context is selected exclusively.
    // If both or neither, we don't filter by context on backend (or we could improve backend to accept list).
    // The previous mock implementation filtered strictly.
    // For now, let's just pass context if ONLY one is selected, otherwise null (all).
    // Actually our backend mock takes single context.
    const contextVariable =
        contextFilters[MobileUserContext.MOBILE_BANKING] && !contextFilters[MobileUserContext.WALLET] ? MobileUserContext.MOBILE_BANKING :
            !contextFilters[MobileUserContext.MOBILE_BANKING] && contextFilters[MobileUserContext.WALLET] ? MobileUserContext.WALLET :
                undefined;

    const { data, loading, error, refetch } = useQuery<TicketsData>(GET_TICKETS, {
        variables: {
            status: statusVariable,
            context: contextVariable,
            search: searchTerm || undefined,
            page: 1,
            limit: 50
        },
    });

    useSubscription(gql`subscription TicketUpdated { ticketUpdated }`, {
        onData: () => { void refetch(); },
    });

    const tickets = data?.tickets.tickets || [];

    const filteredTickets = useMemo(() => {
        if (!dateFrom && !dateTo) return tickets;
        const from = dateFrom ? new Date(dateFrom) : null;
        const to = dateTo ? new Date(dateTo) : null;
        if (to) to.setHours(23, 59, 59, 999);
        return tickets.filter((t: Ticket) => {
            const d = new Date(t.createdAt);
            if (from && d < from) return false;
            if (to && d > to) return false;
            return true;
        });
    }, [tickets, dateFrom, dateTo]);

    // Helper to render priority badge
    const renderPriority = (priority: TicketPriority) => {
        const styles = {
            [TicketPriority.LOW]: "bg-slate-100 text-slate-700 hover:bg-slate-100/80",
            [TicketPriority.MEDIUM]: "bg-blue-100 text-blue-700 hover:bg-blue-100/80",
            [TicketPriority.HIGH]: "bg-orange-100 text-orange-700 hover:bg-orange-100/80",
            [TicketPriority.CRITICAL]: "bg-red-100 dark:bg-red-900/30 text-destructive hover:bg-red-100 dark:hover:bg-red-900/30 dark:bg-red-900/30/80",
        };
        return <Badge className={`${styles[priority]} border-0`}>{priority}</Badge>;
    };

    // Helper to render context icon
    const renderContext = (context: MobileUserContext) => {
        return context === MobileUserContext.MOBILE_BANKING ? (
            <div className="flex items-center gap-1.5 text-xs text-sky-700 bg-sky-50 px-2 py-0.5 rounded border border-sky-100">
                <Smartphone className="w-3.5 h-3.5" />
                <span>Mobile Banking</span>
            </div>
        ) : (
            <div className="flex items-center gap-1.5 text-xs text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-100">
                <Wallet className="w-3.5 h-3.5" />
                <span>Wallet</span>
            </div>
        );
    };

    // Helper to safely format date
    const formatDate = (dateString: string) => {
        if (!dateString) return "N/A";
        const date = new Date(dateString);
        // Check if date is valid
        if (isNaN(date.getTime())) return "N/A";
        return date.toLocaleDateString();
    };

    // Helper to safely format time
    const formatTime = (dateString: string) => {
        if (!dateString) return "";
        const date = new Date(dateString);
        // Check if date is valid
        if (isNaN(date.getTime())) return "";
        return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    };

    const columns: DataTableColumn<Ticket>[] = [
        {
            id: "subject",
            header: "Subject",
            accessor: (row) => (
                <div className="space-y-1">
                    <div className="font-medium">{row.subject}</div>
                    {row.lastMessage && (
                        <div className="text-xs text-muted-foreground truncate max-w-md">
                            {row.lastMessage}
                        </div>
                    )}
                </div>
            ),
        },
        {
            id: "customer",
            header: "Customer",
            accessor: (row) => (
                <div className="space-y-0.5">
                    <div className="text-sm">{row.user?.username || "N/A"}</div>
                    {row.user?.phoneNumber && (
                        <div className="text-xs text-muted-foreground">{row.user.phoneNumber}</div>
                    )}
                </div>
            ),
        },
        {
            id: "context",
            header: "Context",
            accessor: (row) => renderContext(row.context),
            alignCenter: true,
        },
        {
            id: "priority",
            header: "Priority",
            accessor: (row) => renderPriority(row.priority),
            alignCenter: true,
        },
        {
            id: "status",
            header: "Status",
            accessor: (row) => {
                const tone =
                    row.status === TicketStatus.OPEN ? "info" :
                    row.status === TicketStatus.IN_PROGRESS ? "warning" :
                    row.status === TicketStatus.RESOLVED ? "success" :
                    "neutral";
                return (
                    <StatusBadge
                        status={row.status}
                        label={row.status.replace("_", " ")}
                        tone={tone}
                    />
                );
            },
            alignCenter: true,
        },
        {
            id: "category",
            header: "Category",
            accessor: (row) => (
                <Badge variant="outline" className="text-xs">
                    {row.category}
                </Badge>
            ),
        },
        {
            id: "updated",
            header: "Last Updated",
            accessor: (row) => (
                <div className="text-sm">
                    <div>{formatDate(row.updatedAt)}</div>
                    <div className="text-xs text-muted-foreground">{formatTime(row.updatedAt)}</div>
                </div>
            ),
        },
        {
            id: "actions",
            header: "Actions",
            accessor: (row) => (
                <div className="flex gap-2 justify-center">
                    <FdhActionButton
                        variant="view"
                        size="sm"
                        onClick={() => router.push(`/customer-care/tickets/${row.id}`)}
                    >
                        View
                    </FdhActionButton>
                </div>
            ),
            alignCenter: true,
        },
    ];

    return (
        <TablePageCard
            title="Support Tickets"
            error={error?.message}
        >
            <Tabs defaultValue="ALL" className="w-full" onValueChange={setStatusFilter}>
                <div className="flex items-center justify-between">
                    <TabsList>
                        <TabsTrigger value="ALL">All Tickets</TabsTrigger>
                        <TabsTrigger value={TicketStatus.OPEN}>Open</TabsTrigger>
                        <TabsTrigger value={TicketStatus.IN_PROGRESS}>In Progress</TabsTrigger>
                        <TabsTrigger value={TicketStatus.RESOLVED}>Resolved</TabsTrigger>
                        <TabsTrigger value={TicketStatus.CLOSED}>Closed</TabsTrigger>
                    </TabsList>
                </div>

                <div className="mt-4">
                    <DataTable
                        data={filteredTickets}
                        columns={columns}
                        searchableKeys={["subject", "status", "priority", "context", "category"]}
                        searchPlaceholder="Search tickets..."
                        pageSize={10}
                        showRowNumbers
                        filters={
                            <div className="flex items-center gap-2 flex-wrap">
                                <label className="text-sm text-muted-foreground">From</label>
                                <Input
                                    type="date"
                                    value={dateFrom}
                                    onChange={(e) => setDateFrom(e.target.value)}
                                    className="h-9 w-auto text-sm"
                                />
                                <label className="text-sm text-muted-foreground">To</label>
                                <Input
                                    type="date"
                                    value={dateTo}
                                    onChange={(e) => setDateTo(e.target.value)}
                                    className="h-9 w-auto text-sm"
                                />
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-9"
                                    onClick={() => {
                                        const range = getCurrentMonthRange();
                                        setDateFrom(range.from);
                                        setDateTo(range.to);
                                    }}
                                >
                                    This Month
                                </Button>
                                <div className="relative">
                                    <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                    <Input
                                        placeholder="Search tickets..."
                                        className="w-[250px] pl-8"
                                        value={searchTerm}
                                        onChange={(e) => setSearchTerm(e.target.value)}
                                    />
                                </div>

                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <Button variant="outline" size="icon" className="text-muted-foreground">
                                            <Filter className="h-4 w-4" />
                                        </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end" className="w-56">
                                        <DropdownMenuLabel>Filter by Context</DropdownMenuLabel>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuCheckboxItem
                                            checked={contextFilters[MobileUserContext.MOBILE_BANKING]}
                                            onCheckedChange={(checked) =>
                                                setContextFilters(prev => ({ ...prev, [MobileUserContext.MOBILE_BANKING]: checked }))
                                            }
                                        >
                                            Mobile Banking
                                        </DropdownMenuCheckboxItem>
                                        <DropdownMenuCheckboxItem
                                            checked={contextFilters[MobileUserContext.WALLET]}
                                            onCheckedChange={(checked) =>
                                                setContextFilters(prev => ({ ...prev, [MobileUserContext.WALLET]: checked }))
                                            }
                                        >
                                            Wallet
                                        </DropdownMenuCheckboxItem>
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            </div>
                        }
                    />
                </div>
            </Tabs>
        </TablePageCard>
    );
}
