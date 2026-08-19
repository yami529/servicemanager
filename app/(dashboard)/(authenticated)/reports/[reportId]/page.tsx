"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { REPORT_DEFINITIONS } from "@/lib/reports/definitions";
import { ReportTable } from "@/components/reports/report-table";
import { ReportChart } from "@/components/reports/report-chart";
import { Loader2, Download, FileSpreadsheet, FileText, Play, RotateCcw, Table2, BarChart3, LayoutTemplate } from "lucide-react";

export default function ReportPage() {
  const params = useParams();
  const router = useRouter();
  const reportId = params.reportId as string;

  const definition = useMemo(
    () => REPORT_DEFINITIONS.find((d) => d.slug === reportId),
    [reportId]
  );

  const [filters, setFilters] = useState<Record<string, string>>({});
  const [page, setPage] = useState(1);
  const [pageSize] = useState(100);
  const [results, setResults] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [branches, setBranches] = useState<{ id: string; name: string }[]>([]);

  // Export state
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<string | null>(null);
  const [jobError, setJobError] = useState<string | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!definition) return;

    const initial: Record<string, string> = {};
    const today = new Date().toISOString().split("T")[0];
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    for (const filter of definition.filters) {
      if (filter.type === "date") {
        if (filter.key === "dateFrom") initial[filter.key] = thirtyDaysAgo.toISOString().split("T")[0];
        else if (filter.key === "dateTo") initial[filter.key] = today;
      } else if (filter.type === "select") {
        initial[filter.key] = filter.options[0]?.value || "";
      }
    }
    setFilters(initial);
    setPage(1);
    setResults(null);
  }, [definition]);

  useEffect(() => {
    if (!definition) return;
    const needsBranches = definition.filters.some((f) => f.type === "branch-select");
    if (!needsBranches) return;

    fetch("/api/reports/meta/branches")
      .then((r) => r.json())
      .then((data) => setBranches(data.branches || []))
      .catch(console.error);
  }, [definition]);

  useEffect(() => {
    if (!jobId) return;

    const interval = setInterval(async () => {
      const res = await fetch(`/api/reports/exports/${jobId}`);
      const data = await res.json();
      setJobStatus(data.status);
      if (data.status === "COMPLETED") {
        setDownloadUrl(data.downloadUrl);
        clearInterval(interval);
      } else if (data.status === "FAILED") {
        setJobError(data.error || "Export failed");
        clearInterval(interval);
      }
    }, 5000);

    return () => clearInterval(interval);
  }, [jobId]);

  if (!definition) {
    return (
      <div className="p-6">
        <Button variant="outline" onClick={() => router.push("/reports")}>
          ← Back to Reports
        </Button>
        <p className="mt-4 text-muted-foreground">Report not found.</p>
      </div>
    );
  }

  const requiredFiltersFilled = definition.filters.every((f) => {
    if (!f.required) return true;
    return !!filters[f.key];
  });

  async function runReport(targetPage = page) {
    setLoading(true);
    setResults(null);
    try {
      const query = new URLSearchParams();
      query.set("page", String(targetPage));
      query.set("pageSize", String(pageSize));
      for (const [key, value] of Object.entries(filters)) {
        if (value) query.set(key, value);
      }
      const res = await fetch(`/api/reports/${reportId}?${query.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to run report");
      }
      setResults(data);
    } catch (err: any) {
      alert(err.message);
    } finally {
      setLoading(false);
    }
  }

  function exportUrl(format: string) {
    const query = new URLSearchParams();
    query.set("format", format);
    for (const [key, value] of Object.entries(filters)) {
      if (value) query.set(key, value);
    }
    return `/api/reports/${reportId}?${query.toString()}`;
  }

  async function queueExport(format: string) {
    setJobId(null);
    setJobStatus("PENDING");
    setJobError(null);
    setDownloadUrl(null);

    const res = await fetch(`/api/reports/${reportId}/queue-export`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ format, filters }),
    });
    const data = await res.json();
    if (!res.ok) {
      setJobStatus("FAILED");
      setJobError(data.error || "Failed to queue export");
      return;
    }
    setJobId(data.jobId);
  }

  const total = results?.total ?? 0;
  const pages = results?.pages ?? 0;
  const xlsxCap = 50000;
  const pdfCap = 10000;

  return (
    <div className="space-y-6 p-6">
      <Button variant="outline" size="sm" onClick={() => router.push("/reports")}>
        ← Back to Reports
      </Button>

      <div>
        <h1 className="text-2xl font-bold">{definition.name}</h1>
        <p className="text-muted-foreground">{definition.description}</p>
        <Badge variant="secondary" className="mt-2 font-mono">
          UAT Ref: {definition.uatRef}
        </Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Report Parameters</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {definition.filters.map((filter) => (
              <div key={filter.key} className="space-y-2">
                <Label>
                  {filter.label}
                  {filter.required && <span className="text-red-500"> *</span>}
                </Label>
                {filter.type === "date" && (
                  <Input
                    type="date"
                    value={filters[filter.key] || ""}
                    onChange={(e) =>
                      setFilters((prev) => ({ ...prev, [filter.key]: e.target.value }))
                    }
                  />
                )}
                {filter.type === "select" && (
                  <Select
                    value={filters[filter.key] || ""}
                    onValueChange={(v) =>
                      setFilters((prev) => ({ ...prev, [filter.key]: v }))
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {filter.options.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                {filter.type === "branch-select" && (
                  <Select
                    value={filters[filter.key] || ""}
                    onValueChange={(v) =>
                      setFilters((prev) => ({ ...prev, [filter.key]: v }))
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select branch" />
                    </SelectTrigger>
                    <SelectContent>
                      {branches.map((b) => (
                        <SelectItem key={b.id} value={b.id}>
                          {b.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
            ))}
          </div>

          <Button
            onClick={() => { setPage(1); runReport(1); }}
            disabled={loading || !requiredFiltersFilled}
            className="mt-2"
          >
            {loading ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Play className="mr-2 h-4 w-4" />
            )}
            Run Report
          </Button>
        </CardContent>
      </Card>

      {results && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">
              Results{" "}
              <span className="text-muted-foreground font-normal">
                ({total} total)
              </span>
            </CardTitle>
            <div className="flex items-center gap-2">
              {total <= xlsxCap ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => window.open(exportUrl("xlsx"), "_blank")}
                >
                  <FileSpreadsheet className="mr-2 h-4 w-4" />
                  Download Excel
                </Button>
              ) : !jobId ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => queueExport("xlsx")}
                >
                  <Download className="mr-2 h-4 w-4" />
                  Queue Excel Export
                </Button>
              ) : null}
              {total <= pdfCap ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => window.open(exportUrl("pdf"), "_blank")}
                >
                  <FileText className="mr-2 h-4 w-4" />
                  Download PDF
                </Button>
              ) : !jobId ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => queueExport("pdf")}
                >
                  <Download className="mr-2 h-4 w-4" />
                  Queue PDF Export
                </Button>
              ) : null}
              {jobId && (
                <div className="flex items-center gap-2">
                  <Badge
                    variant={
                      jobStatus === "COMPLETED"
                        ? "default"
                        : jobStatus === "FAILED"
                        ? "destructive"
                        : "secondary"
                    }
                  >
                    {jobStatus === "PENDING" && "Queued…"}
                    {jobStatus === "PROCESSING" && "Generating…"}
                    {jobStatus === "COMPLETED" && "Ready"}
                    {jobStatus === "FAILED" && "Failed"}
                  </Badge>
                  {downloadUrl && (
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="outline" asChild>
                        <a href={downloadUrl} target="_blank" rel="noreferrer">
                          Download
                        </a>
                      </Button>
                      <span className="text-xs text-muted-foreground">
                        Link expires in 24h
                      </span>
                    </div>
                  )}
                  {jobError && (
                    <Button size="sm" variant="ghost" onClick={() => setJobId(null)}>
                      <RotateCcw className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {definition.chartConfig ? (
              <Tabs defaultValue="table" className="w-full">
                <TabsList className="mb-4">
                  <TabsTrigger value="table">
                    <Table2 className="mr-1 h-4 w-4" />
                    Table
                  </TabsTrigger>
                  <TabsTrigger value="chart">
                    <BarChart3 className="mr-1 h-4 w-4" />
                    Chart
                  </TabsTrigger>
                  <TabsTrigger value="both">
                    <LayoutTemplate className="mr-1 h-4 w-4" />
                    Both
                  </TabsTrigger>
                </TabsList>
                <TabsContent value="table">
                  <ReportTable
                    columns={definition.columns}
                    rows={results.rows}
                    loading={loading}
                    serverPage={page}
                    serverTotalPages={pages}
                    serverTotal={total}
                    onPageChange={(p) => {
                      setPage(p);
                      runReport(p);
                    }}
                  />
                </TabsContent>
                <TabsContent value="chart">
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
                      <span>
                        Page {page} of {pages} — {total} total records
                      </span>
                      <div className="flex gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={page === 1 || loading}
                          onClick={() => {
                            const p = Math.max(1, page - 1);
                            setPage(p);
                            runReport(p);
                          }}
                        >
                          Previous
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={page === pages || loading}
                          onClick={() => {
                            const p = Math.min(pages, page + 1);
                            setPage(p);
                            runReport(p);
                          }}
                        >
                          Next
                        </Button>
                      </div>
                    </div>
                    <ReportChart
                      rows={results.rows}
                      config={definition.chartConfig}
                      height={450}
                      loading={loading}
                    />
                  </div>
                </TabsContent>
                <TabsContent value="both">
                  <div className="space-y-6">
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
                        <span>
                          Page {page} of {pages} — {total} total records
                        </span>
                        <div className="flex gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={page === 1 || loading}
                            onClick={() => {
                              const p = Math.max(1, page - 1);
                              setPage(p);
                              runReport(p);
                            }}
                          >
                            Previous
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={page === pages || loading}
                            onClick={() => {
                              const p = Math.min(pages, page + 1);
                              setPage(p);
                              runReport(p);
                            }}
                          >
                            Next
                          </Button>
                        </div>
                      </div>
                      <ReportChart
                        rows={results.rows}
                        config={definition.chartConfig}
                        height={400}
                        loading={loading}
                      />
                    </div>
                    <ReportTable
                      columns={definition.columns}
                      rows={results.rows}
                      loading={loading}
                      serverPage={page}
                      serverTotalPages={pages}
                      serverTotal={total}
                      onPageChange={(p) => {
                        setPage(p);
                        runReport(p);
                      }}
                    />
                  </div>
                </TabsContent>
              </Tabs>
            ) : (
              <ReportTable
                columns={definition.columns}
                rows={results.rows}
                loading={loading}
                serverPage={page}
                serverTotalPages={pages}
                serverTotal={total}
                onPageChange={(p) => {
                  setPage(p);
                  runReport(p);
                }}
              />
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
