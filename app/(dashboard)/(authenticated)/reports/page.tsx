"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { REPORT_DEFINITIONS, ReportCategory } from "@/lib/reports/definitions";
import { BarChart3, Search } from "lucide-react";

const categoryColors: Record<ReportCategory, string> = {
  registrations: "bg-blue-100 text-blue-800 hover:bg-blue-100",
  transactions: "bg-green-100 text-green-800 hover:bg-green-100",
  exceptions: "bg-red-100 text-red-800 hover:bg-red-100",
};

export default function ReportsHubPage() {
  const router = useRouter();
  const [search, setSearch] = useState("");

  const filtered = REPORT_DEFINITIONS.filter((r) => {
    const q = search.toLowerCase();
    return (
      r.slug.toLowerCase().includes(q) ||
      r.name.toLowerCase().includes(q) ||
      r.uatRef.toLowerCase().includes(q) ||
      r.description.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center gap-3">
        <BarChart3 className="h-6 w-6 text-primary" />
        <h1 className="text-2xl font-bold">Reports</h1>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Search reports by name, UAT ref, or description..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>

      <div className="rounded-md border">
        <table className="w-full text-sm">
          <thead className="bg-muted">
            <tr>
              <th className="px-4 py-3 text-left font-medium">UAT Ref</th>
              <th className="px-4 py-3 text-left font-medium">Name</th>
              <th className="px-4 py-3 text-left font-medium">Description</th>
              <th className="px-4 py-3 text-left font-medium">Category</th>
              <th className="px-4 py-3 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((report) => (
              <tr key={report.slug} className="border-t hover:bg-muted/50">
                <td className="px-4 py-3">
                  <Badge variant="secondary" className="font-mono">
                    {report.uatRef}
                  </Badge>
                </td>
                <td className="px-4 py-3 font-medium">{report.name}</td>
                <td className="px-4 py-3 text-muted-foreground">
                  {report.description}
                </td>
                <td className="px-4 py-3">
                  <Badge className={categoryColors[report.category]}>
                    {report.category}
                  </Badge>
                </td>
                <td className="px-4 py-3 text-right">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => router.push(`/reports/${report.slug}`)}
                  >
                    Open →
                  </Button>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                  No reports match your search.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
