"use client";

import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type TablePageCardProps = {
  title: React.ReactNode;
  controls?: React.ReactNode;
  error?: string;
  children: React.ReactNode;
};

export function TablePageCard({
  title,
  controls,
  error,
  children,
}: TablePageCardProps) {
  return (
    <div className="min-h-screen bg-background px-4 py-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>{title}</CardTitle>
          {controls && (
            <div className="flex items-center gap-2 flex-wrap">{controls}</div>
          )}
        </CardHeader>
        <CardContent>
          {error && <p className="text-sm text-destructive mb-4">{error}</p>}
          {children}
        </CardContent>
      </Card>
    </div>
  );
}
