"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { Sun, Moon, Monitor, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type ThemeToggleProps = {
  collapsed?: boolean;
};

export function ThemeToggle({ collapsed = false }: ThemeToggleProps) {
  const { theme, setTheme } = useTheme();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={`w-full text-white transition-all duration-300 hover:bg-white/20 hover:translate-x-1 ${collapsed ? "justify-center px-2" : "justify-start gap-2"}`}
        >
          <Sun className="h-4 w-4 shrink-0 text-fdh-orange rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
          <Moon className="absolute h-4 w-4 shrink-0 text-fdh-orange rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
          {!collapsed && <span className="truncate">Theme</span>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={collapsed ? "right" : "bottom"}
        align="start"
        className="w-40"
      >
        <DropdownMenuItem
          className="flex items-center gap-2 cursor-pointer"
          onSelect={() => setTheme("light")}
        >
          <Sun className="h-4 w-4" />
          <span>Light</span>
          {theme === "light" && (
            <Check className="ml-auto h-3.5 w-3.5 text-primary" />
          )}
        </DropdownMenuItem>
        <DropdownMenuItem
          className="flex items-center gap-2 cursor-pointer"
          onSelect={() => setTheme("dark")}
        >
          <Moon className="h-4 w-4" />
          <span>Dark</span>
          {theme === "dark" && (
            <Check className="ml-auto h-3.5 w-3.5 text-primary" />
          )}
        </DropdownMenuItem>
        <DropdownMenuItem
          className="flex items-center gap-2 cursor-pointer"
          onSelect={() => setTheme("system")}
        >
          <Monitor className="h-4 w-4" />
          <span>System</span>
          {theme === "system" && (
            <Check className="ml-auto h-3.5 w-3.5 text-primary" />
          )}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
