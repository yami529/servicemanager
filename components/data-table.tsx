"use client";

import type React from "react";
import { useEffect, useMemo, useState } from "react";
import { useI18n } from "@/components/providers/i18n-provider";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export const COMMON_TABLE_HEADERS = {
  index: "#",
  order: "Order",
  icon: "Icon",
  name: "Name",
  category: "Category",
  email: "Email",
  phoneNumber: "Phone number",
  customerNumber: "Customer number",
  username: "Username",
  status: "Status",
  active: "Active",
  testing: "Testing",
  created: "Created",
  createdAt: "Created At",
  dateTime: "Date & Time",
  actions: "Actions",
  accountNumber: "Account Number",
  customerInfo: "Customer Info",
  source: "Source",
  sourceIp: "Source IP",
  retries: "Retries",
  date: "Date",
  reference: "Reference",
  amount: "Amount",
  balance: "Balance",
  schema: "Schema",
  tableName: "Table name",
  serviceName: "Service Name",
  interval: "Interval",
  deviceName: "Device Name",
  modelOs: "Model / OS",
  lastUsed: "Last Used",
  device: "Device",
  ipAddress: "IP Address",
  failureReason: "Failure Reason",
  bank: "Bank",
  context: "Context",
  description: "Description",
  type: "Type",
  details: "Details",
  user: "User",
  account: "Account",
  holderName: "Holder Name",
  fromAccount: "From Account",
  toAccount: "To Account",
  quantity: "Quantity",
  collectionPoint: "Collection Point",
  requested: "Requested",
  transactionType: "Transaction Type",
  location: "Location",
  targetTable: "Target Table",
  lastRun: "Last Run",
  nextRun: "Next Run",
  filename: "Filename",
  size: "Size",
  tokens: "Tokens",
  apiCalls: "API Calls",
  attachedTo: "Attached To",
  contactEmail: "Contact Email",
  biller: "Biller",
  externalRef: "External Ref",
  version: "Version",
  view: "View",
  edit: "Edit",
  delete: "Delete",
  add: "Add",
  create: "Create",
  update: "Update",
  remove: "Remove",
  save: "Save",
  cancel: "Cancel",
  confirm: "Confirm",
  close: "Close",
  reply: "Reply",
  generate: "Generate",
  activate: "Activate",
  suspend: "Suspend",
  revoke: "Revoke",
  expires: "Expires",
  usage: "Usage",
} as const;

export type DataTableColumn<T> = {
  id: string;
  header: React.ReactNode;
  accessor: (row: T) => React.ReactNode;
  sortKey?: keyof T;
  alignRight?: boolean;
  alignCenter?: boolean;
  width?: string | number;
};

export type DataTableProps<T> = {
  data: T[];
  columns: DataTableColumn<T>[];
  searchableKeys?: (keyof T)[];
  filterFn?: (row: T, query: string) => boolean;
  initialSortKey?: keyof T;
  pageSize?: number;
  searchPlaceholder?: string;
  showRowNumbers?: boolean;
  rowNumberHeader?: React.ReactNode;
  initialSortDirection?: "asc" | "desc";
  hideSearch?: boolean;
  // Server-mode props — provide any of these to activate server-driven pagination
  onSearch?: (query: string) => void;
  onPageChange?: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  serverPage?: number;
  serverTotalPages?: number;
  serverTotal?: number;
  serverLoading?: boolean;
  // Controlled search — when provided the input is fully controlled externally
  search?: string;
  filters?: React.ReactNode;
  // Sortable drag-and-drop (optional)
  sortable?: {
    /** IDs in the current order. */
    ids: string[];
    /** Called when the user drops a row. Parent must update `data` order. */
    onDragEnd: (event: DragEndEvent) => void;
    /** Render a sortable wrapper around the row contents. */
    rowId: (row: T) => string;
  };
};

type SortableRowProps = {
  rowId: string;
  children: React.ReactNode;
};

function SortableRow({ rowId, children }: SortableRowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: rowId });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.6 : 1,
  };

  return (
    <TableRow
      ref={setNodeRef}
      style={style}
      className="hover:bg-muted data-[dragging=true]:bg-muted/80"
      data-dragging={isDragging}
    >
      <TableCell className="w-10 px-2 text-center align-middle">
        <div
          className="cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground flex justify-center"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="h-4 w-4" />
        </div>
      </TableCell>
      {children}
    </TableRow>
  );
}

export function DataTable<T extends Record<string, any>>({
  data,
  columns,
  searchableKeys = [],
  filterFn,
  initialSortKey,
  pageSize = 10,
  searchPlaceholder = "Search",
  showRowNumbers = false,
  rowNumberHeader = "#",
  initialSortDirection = "asc",
  hideSearch = false,
  onSearch,
  onPageChange,
  onPageSizeChange,
  serverPage,
  serverTotalPages,
  serverTotal,
  serverLoading,
  search: searchProp,
  filters,
  sortable,
}: DataTableProps<T>) {
  const { translate } = useI18n();
  const searchPlaceholderKey = "common.table.searchPlaceholder";
  const translatedSearchPlaceholder = translate(searchPlaceholderKey);
  const searchPlaceholderDefault =
    translatedSearchPlaceholder === searchPlaceholderKey ? "Search" : translatedSearchPlaceholder;
  const isControlledSearch = searchProp !== undefined;
  const [searchState, setSearchState] = useState(isControlledSearch ? searchProp : "");
  const search = isControlledSearch ? searchProp : searchState;
  const setSearch = isControlledSearch
    ? (value: string) => {
        // In controlled mode we still call onSearch so the parent updates,
        // but we don't mutate internal state.
        if (isServerMode && onSearch) {
          onSearch(value);
        }
      }
    : setSearchState;
  const [sortKey, setSortKey] = useState<keyof T | undefined>(initialSortKey);
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">(initialSortDirection);
  const [page, setPage] = useState(1);
  const [pageSizeState, setPageSizeState] = useState(pageSize);
  const isServerMode = !!onSearch || !!onPageChange;

  // Sync internal page size with prop when parent changes it explicitly
  useEffect(() => {
    setPageSizeState(pageSize);
  }, [pageSize]);

  function normalizeHeader(value: string) {
    return value.toLowerCase().trim().replace(/\s+/g, " ");
  }

  const commonHeaderMap: Record<string, string> = {
    "#": "common.table.columns.index",
    "index": "common.table.columns.index",
    "order": "common.table.columns.order",
    "icon": "common.table.columns.icon",
    "name": "common.table.columns.name",
    "description": "common.table.columns.description",
    "category": "common.table.columns.category",
    "type": "common.table.columns.type",
    "label": "common.table.columns.label",
    "workflow": "common.table.columns.workflow",
    "version": "common.table.columns.version",
    "status": "common.table.columns.status",
    "active": "common.table.columns.active",
    "testing": "common.table.columns.testing",
    "email": "common.table.columns.email",
    "contact email": "common.table.columns.contactEmail",
    "phone": "common.table.columns.phone",
    "user": "common.table.columns.user",
    "user name": "common.table.columns.username",
    "username": "common.table.columns.username",
    "username/phone": "common.table.columns.usernamePhone",
    "phone number": "common.table.columns.phoneNumber",
    "customer number": "common.table.columns.customerNumber",
    "account": "common.table.columns.account",
    "account number": "common.table.columns.accountNumber",
    "holder name": "common.table.columns.holderName",
    "from account": "common.table.columns.fromAccount",
    "to account": "common.table.columns.toAccount",
    "quantity": "common.table.columns.quantity",
    "collection point": "common.table.columns.collectionPoint",
    "requested": "common.table.columns.requested",
    "transaction type": "common.table.columns.transactionType",
    "context": "common.table.columns.context",
    "location": "common.table.columns.location",
    "device": "common.table.columns.device",
    "device name": "common.table.columns.deviceName",
    "model / os": "common.table.columns.modelOs",
    "model/os": "common.table.columns.modelOs",
    "ip address": "common.table.columns.ipAddress",
    "failure reason": "common.table.columns.failureReason",
    "date": "common.table.columns.date",
    "date & time": "common.table.columns.dateTime",
    "date/time": "common.table.columns.dateTime",
    "reference": "common.table.columns.reference",
    "amount": "common.table.columns.amount",
    "balance": "common.table.columns.balance",
    "customer info": "common.table.columns.customerInfo",
    "source": "common.table.columns.source",
    "source ip": "common.table.columns.sourceIp",
    "retries": "common.table.columns.retries",
    "target table": "common.table.columns.targetTable",
    "last run": "common.table.columns.lastRun",
    "next run": "common.table.columns.nextRun",
    "filename": "common.table.columns.filename",
    "size": "common.table.columns.size",
    "tokens": "common.table.columns.tokens",
    "api calls": "common.table.columns.apiCalls",
    "attached to": "common.table.columns.attachedTo",
    "created": "common.table.columns.created",
    "created at": "common.table.columns.createdAt",
    "expires": "common.table.columns.expires",
    "usage": "common.table.columns.usage",
    "last used": "common.table.columns.lastUsed",
    "actions": "common.table.columns.actions",
    "details": "common.table.columns.details",
    "schema": "common.table.columns.schema",
    "table name": "common.table.columns.tableName",
    "service name": "common.table.columns.serviceName",
    "interval": "common.table.columns.interval",
    "biller": "common.table.columns.biller",
    "external ref": "common.table.columns.externalRef",
  };

  function renderHeader(header: React.ReactNode) {
    if (typeof header !== "string") return header;
    const key = commonHeaderMap[normalizeHeader(header)];
    return key ? translate(key) : header;
  }

  const filteredAndSorted = useMemo(() => {
    if (isServerMode) return data;

    const text = search.toLowerCase().trim();
    let items = data;

    if (text.length > 0) {
      if (filterFn) {
        items = items.filter((item) => filterFn(item, text));
      } else if (searchableKeys.length > 0) {
        items = items.filter((item) => {
          return searchableKeys.some((key) => {
            const value = item[key];
            if (value == null) return false;
            return String(value).toLowerCase().includes(text);
          });
        });
      }
    }

    if (sortKey) {
      items = [...items].sort((a, b) => {
        const aValue = a[sortKey];
        const bValue = b[sortKey];
        if (aValue == null && bValue == null) return 0;
        if (aValue == null) return sortDirection === "asc" ? -1 : 1;
        if (bValue == null) return sortDirection === "asc" ? 1 : -1;
        if (aValue < bValue) return sortDirection === "asc" ? -1 : 1;
        if (aValue > bValue) return sortDirection === "asc" ? 1 : -1;
        return 0;
      });
    }

    return items;
  }, [data, search, searchableKeys, filterFn, sortKey, sortDirection, isServerMode]);

  const total = isServerMode ? (serverTotal ?? 0) : filteredAndSorted.length;
  const totalPages = isServerMode
    ? (serverTotalPages ?? 1)
    : Math.max(1, Math.ceil(total / pageSizeState));
  const currentPage = isServerMode ? (serverPage ?? 1) : Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * pageSizeState;
  const endIndex = startIndex + pageSizeState;
  const pageItems = isServerMode ? filteredAndSorted : filteredAndSorted.slice(startIndex, endIndex);

  function toggleSort(columnSortKey?: keyof T) {
    if (!columnSortKey) return;
    if (sortKey === columnSortKey) {
      setSortDirection((previous) => (previous === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(columnSortKey);
      setSortDirection("asc");
    }
  }

  return (
    <div className="space-y-4">
      {(!hideSearch || filters) && (
        <div
          data-testid="toolbar"
          className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
        >
          {!hideSearch && (
            <Input
              placeholder={searchPlaceholder || searchPlaceholderDefault}
              value={search}
              onChange={(event) => {
                const value = event.target.value;
                if (!isControlledSearch) {
                  setSearchState(value);
                }
                setPage(1);
                if (isServerMode && onSearch) {
                  onSearch(value);
                }
              }}
              className="h-8 w-full max-w-xs text-sm"
            />
          )}
          {filters && (
            <div className="flex items-center gap-2 flex-wrap">{filters}</div>
          )}
        </div>
      )}

      <div className="rounded-md border overflow-x-auto">
        <Table className="min-w-max table-auto">
          <TableHeader className="bg-muted">
            <TableRow>
              {sortable && (
                <TableHead className="w-10 px-2 text-center" aria-label="Drag to reorder">
                  <GripVertical className="h-4 w-4 mx-auto text-muted-foreground" />
                </TableHead>
              )}
              {showRowNumbers && (
                <TableHead className="whitespace-nowrap text-center">
                  {renderHeader(rowNumberHeader)}
                </TableHead>
              )}
              {columns.map((column) => (
                <TableHead
                  key={column.id}
                  className={
                    (column.sortKey && !isServerMode && !sortable ? "cursor-pointer select-none " : "") +
                    (column.id === "actions"
                      ? "whitespace-nowrap text-center"
                      : column.alignRight
                        ? "whitespace-nowrap text-right"
                        : column.alignCenter
                          ? "whitespace-nowrap text-center"
                          : "whitespace-nowrap")
                  }
                  onClick={() => !isServerMode && !sortable && toggleSort(column.sortKey)}
                >
                  {renderHeader(column.header)}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody className="divide-y divide-border">
            {isServerMode && serverLoading ? (
              // Skeleton rows during server loading
              Array.from({ length: pageSizeState }).map((_, index) => (
                <TableRow key={`skeleton-${index}`} className="hover:bg-muted">
                  {sortable && (
                    <TableCell className="w-10 px-2 text-center">
                      <Skeleton className="h-4 w-4 mx-auto" />
                    </TableCell>
                  )}
                  {showRowNumbers && (
                    <TableCell className="text-center whitespace-nowrap">
                      <Skeleton className="h-4 w-6 mx-auto" />
                    </TableCell>
                  )}
                  {columns.map((column) => (
                    <TableCell
                      key={column.id}
                      className={
                        column.id === "actions"
                          ? "text-center whitespace-normal break-words"
                          : column.alignRight
                            ? "text-right whitespace-normal break-words"
                            : column.alignCenter
                              ? "text-center whitespace-normal break-words"
                              : "whitespace-normal break-words"
                      }
                    >
                      <Skeleton className="h-4 w-full" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <SortableContext
                items={sortable ? sortable.ids : []}
                strategy={verticalListSortingStrategy}
              >
                {pageItems.map((row, index) => {
                  const cells = (
                    <>
                      {showRowNumbers && (
                        <TableCell className="text-center whitespace-nowrap">
                          {startIndex + index + 1}
                        </TableCell>
                      )}
                      {columns.map((column) => (
                        <TableCell
                          key={column.id}
                          className={
                            column.id === "actions"
                              ? "text-center whitespace-normal break-words"
                              : column.alignRight
                                ? "text-right whitespace-normal break-words"
                                : column.alignCenter
                                  ? "text-center whitespace-normal break-words"
                                  : "whitespace-normal break-words"
                          }
                        >
                          {column.id === "actions" ? (
                            <div className="flex justify-center">{column.accessor(row)}</div>
                          ) : (
                            column.accessor(row)
                          )}
                        </TableCell>
                      ))}
                    </>
                  );

                  if (sortable) {
                    const rowId = sortable.rowId(row);
                    return (
                      <SortableRow key={rowId} rowId={rowId}>
                        {cells}
                      </SortableRow>
                    );
                  }

                  return (
                    <TableRow key={startIndex + index} className="hover:bg-muted">
                      {cells}
                    </TableRow>
                  );
                })}
                {pageItems.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={
                        columns.length +
                        (showRowNumbers ? 1 : 0) +
                        (sortable ? 1 : 0)
                      }
                      className="text-center text-sm text-muted-foreground"
                    >
                      {translate("common.table.noRecords")}
                    </TableCell>
                  </TableRow>
                )}
              </SortableContext>
            )}
          </TableBody>
        </Table>
      </div>

      {total > 0 && (
        <div
          data-testid="pagination-footer"
          className="flex flex-col gap-2 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-center gap-2">
            <span>{translate("common.table.rowsPerPage")}</span>
            <Input
              type="number"
              min={1}
              max={500}
              value={pageSizeState}
              onChange={(event) => {
                const next = Number(event.target.value) || 1;
                const clamped = Math.min(Math.max(next, 1), 500);
                setPageSizeState(clamped);
                if (!isServerMode) setPage(1);
                if (isServerMode && onPageSizeChange) {
                  onPageSizeChange(clamped);
                }
              }}
              className="h-8 w-20 text-sm"
            />
            <span>
              {translate("common.table.page")} {currentPage} {translate("common.table.of")} {totalPages} — {total} {translate("common.table.totalRecords")}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs sm:text-sm">{translate("common.table.goToPage")}</span>
            <Input
              type="number"
              min={1}
              max={totalPages}
              value={currentPage}
              onChange={(event) => {
                const next = Number(event.target.value) || 1;
                const clamped = Math.min(Math.max(next, 1), totalPages);
                if (isServerMode && onPageChange) {
                  onPageChange(clamped);
                } else {
                  setPage(clamped);
                }
              }}
              className="h-8 w-20 text-sm"
            />
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={currentPage === 1}
                onClick={() => {
                  if (isServerMode && onPageChange) {
                    onPageChange(Math.max(1, currentPage - 1));
                  } else {
                    setPage((previous) => Math.max(1, previous - 1));
                  }
                }}
              >
                {translate("common.table.previous")}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={currentPage === totalPages}
                onClick={() => {
                  if (isServerMode && onPageChange) {
                    onPageChange(Math.min(totalPages, currentPage + 1));
                  } else {
                    setPage((previous) => Math.min(totalPages, previous + 1));
                  }
                }}
              >
                {translate("common.table.next")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
