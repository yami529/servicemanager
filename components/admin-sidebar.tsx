"use client";

import * as React from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { ChevronDown, PanelLeft, LogOut, Check, Globe, type LucideIcon } from "lucide-react";
import { gql, useQuery } from "@apollo/client";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuTrigger, DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";

import { Button } from "@/components/ui/button";
import { useI18n } from "@/components/providers/i18n-provider";
import { useAuth } from "@/components/providers/auth-provider";
import { usePermissions } from "@/lib/hooks/use-permissions";
import { CheckbookRequestsMenu } from "@/components/checkbook/checkbook-requests-menu";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  SIDEBAR_DASHBOARD,
  SIDEBAR_PROFILE,
  SIDEBAR_SECTIONS,
  type SidebarSectionId,
} from "@/lib/navigation/admin-sidebar-nav";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

function NavItem({
  href,
  icon: Icon,
  label,
  collapsed = false,
}: {
  href: string;
  icon: LucideIcon;
  label: string;
  collapsed?: boolean;
}) {
  const pathname = usePathname();
  const active = pathname === href;

  const button = (
    <Button
      asChild
      variant="ghost"
      size="sm"
      className={`w-full text-sidebar-foreground transition-all duration-300 ${collapsed ? "justify-center px-2" : "justify-start gap-2"
        } ${active
          ? "bg-sidebar-primary text-sidebar-primary-foreground"
          : "hover:bg-sidebar-primary/20 hover:translate-x-1"
        }`}
    >
      <Link href={href}>
        <Icon className="h-4 w-4 shrink-0 text-fdh-orange" />
        {!collapsed && <span className="truncate">{label}</span>}
      </Link>
    </Button>
  );

  if (collapsed) {
    return (
      <TooltipProvider delayDuration={0}>
        <Tooltip>
          <TooltipTrigger asChild>{button}</TooltipTrigger>
          <TooltipContent side="right">
            <p>{label}</p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }

  return button;
}

function SectionHeader({
  icon: Icon,
  label,
  collapsed,
  isOpen,
  onToggle,
}: {
  icon: LucideIcon;
  label: string;
  collapsed: boolean;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const content = (
    <button
      type="button"
      onClick={onToggle}
      className={`flex w-full items-center rounded-md px-2 py-2 text-xs font-semibold uppercase tracking-wide text-sidebar-foreground/80 transition-colors hover:bg-sidebar-primary/20 hover:text-sidebar-foreground ${collapsed ? "justify-center" : "justify-between"
        }`}
      aria-expanded={isOpen}
    >
      <span className="flex items-center gap-2">
        <Icon className="h-4 w-4 shrink-0 text-fdh-orange" />
        {!collapsed && <span>{label}</span>}
      </span>
      {!collapsed && (
        <ChevronDown
          className={`h-4 w-4 transition-transform duration-200 ${isOpen ? "rotate-180" : "rotate-0"
            }`}
        />
      )}
    </button>
  );

  if (collapsed) {
    return (
      <TooltipProvider delayDuration={0}>
        <Tooltip>
          <TooltipTrigger asChild>{content}</TooltipTrigger>
          <TooltipContent side="right">
            <p>{label}</p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }

  return content;
}

const GET_ACTIVE_LANGUAGES = gql`
  query GetActiveLanguages {
    languages { code name isDefault isActive }
  }
`;

export function AdminSidebar({ className, onClose }: { className?: string; onClose?: () => void }) {
  const { locale, translate, setLocale } = useI18n();
  const pathname = usePathname();
  const { logout } = useAuth();
  const { hasPermission, hasAnyPermission } = usePermissions();

  const { data: langData } = useQuery(GET_ACTIVE_LANGUAGES);
  const languages: { code: string; name: string; isDefault: boolean; isActive: boolean }[] =
    langData?.languages?.filter((l: any) => l.isActive) ?? [
      { code: "en", name: "English", isDefault: true, isActive: true },
      { code: "pt", name: "Portuguese", isDefault: false, isActive: true },
    ];

  const filteredSections = React.useMemo(() => {
    return SIDEBAR_SECTIONS.filter((section) => {
      if (section.permissions) {
        return hasAnyPermission(section.permissions);
      }
      if (!section.permission) return true;
      return hasPermission(section.permission.resource, section.permission.action);
    });
  }, [hasPermission, hasAnyPermission]);

  const activeSectionById = React.useMemo(() => {
    const result = {} as Record<SidebarSectionId, boolean>;
    for (const section of filteredSections) {
      result[section.id] = section.activePrefixes.some((prefix) =>
        pathname?.startsWith(prefix)
      );
    }
    return result;
  }, [pathname, filteredSections]);

  const [collapsed, setCollapsed] = React.useState(false);

  const [openSections, setOpenSections] = React.useState<
    Record<SidebarSectionId, boolean>
  >(() => {
    const initial = {} as Record<SidebarSectionId, boolean>;
    for (const section of filteredSections) {
      initial[section.id] = section.activePrefixes.some((prefix) =>
        pathname?.startsWith(prefix)
      );
    }
    return initial;
  });

  React.useEffect(() => {
    setOpenSections((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const section of filteredSections) {
        if (activeSectionById[section.id] && !prev[section.id]) {
          next[section.id] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [activeSectionById, filteredSections]);

  function toggleSection(id: SidebarSectionId) {
    setOpenSections((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function renderSection(id: SidebarSectionId) {
    const section = filteredSections.find((s) => s.id === id);
    if (!section) return null;

    const isActive = activeSectionById[id];
    const isOpen = openSections[id];

    // Filter items based on permissions
    const visibleItems = section.items.filter((item) => {
      if (item.permissions) {
        return hasAnyPermission(item.permissions);
      }
      if (!item.permission) return true;
      return hasPermission(item.permission.resource, item.permission.action);
    });

    if (visibleItems.length === 0) return null;

    return (
      <div className="space-y-1" key={section.id}>
        <SectionHeader
          icon={section.icon}
          label={translate(section.labelKey)}
          collapsed={collapsed}
          isOpen={isOpen}
          onToggle={() => toggleSection(id)}
        />
        {!collapsed && (isOpen || isActive) && (
          <div className="space-y-0.5 pl-3">
            {visibleItems.map((item, index) => {
              if (item.kind === "checkbookRequests") {
                return (
                  <CheckbookRequestsMenu
                    key={item.kind}
                    collapsed={collapsed}
                    label={translate(item.labelKey)}
                  />
                );
              }

              return (
                <NavItem
                  key={`${item.href}-${index}`}
                  href={item.href}
                  icon={item.icon}
                  label={translate(item.labelKey)}
                  collapsed={collapsed}
                />
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <aside
      className={`flex h-screen flex-col gap-3 overflow-hidden bg-sidebar text-sidebar-foreground transition-[width] duration-200 rounded-tr-3xl rounded-br-3xl ${collapsed ? "w-16" : "w-64"
        } ${className || ""}`}
    >
      {/* Header with Logo */}
      <div className="flex shrink-0 flex-col items-center px-4 pt-6">
        {!collapsed ? (
          <>
            <Image
              src="/images/logo/whitelogo.svg"
              alt={translate("sidebar.logoAlt")}
              width={150}
              height={40}
              className="w-3/4 max-w-[150px] mb-6 h-auto"
            />
            <div className="w-full h-0.5 bg-fdh-orange mb-4"></div>
          </>
        ) : (
          <div className="mb-4">
            <Image
              src="/images/logo/whitelogo.svg"
              alt={translate("sidebar.logoAlt")}
              width={32}
              height={32}
              className="object-contain"
            />
          </div>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="shrink-0 text-sidebar-foreground hover:bg-sidebar-primary"
          onClick={() => {
            if (onClose) {
              onClose();
            } else {
              setCollapsed((prev) => !prev);
            }
          }}
          aria-label={
            onClose
              ? translate("sidebar.actions.close")
              : collapsed
                ? translate("sidebar.actions.expand")
                : translate("sidebar.actions.collapse")
          }
        >
          <PanelLeft className="h-4 w-4" />
        </Button>
      </div>

      {/* Scrollable Navigation */}
      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-2 pb-2 sidebar-scroll min-h-0">
        {/* Language Switcher */}
        {!collapsed && (
          <div className="m-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="w-full justify-between text-sidebar-foreground hover:bg-sidebar-primary/20 hover:text-sidebar-foreground h-8 px-2"
                >
                  <div className="flex items-center gap-2">
                    <Globe className="h-3.5 w-3.5 shrink-0" />
                    <span className="text-xs">
                      {languages.find((l) => l.code === locale)?.name ?? locale.toUpperCase()}
                    </span>
                  </div>
                  <ChevronDown className="h-3 w-3 opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-48">
                {languages.map((lang, i) => (
                  <React.Fragment key={lang.code}>
                    {lang.isDefault && i > 0 && <DropdownMenuSeparator />}
                    <DropdownMenuItem
                      className="flex items-center justify-between cursor-pointer"
                      onSelect={() => setLocale(lang.code)}
                    >
                      <span>{lang.name} <span className="text-muted-foreground text-xs">{lang.code.toUpperCase()}</span></span>
                      {locale === lang.code && <Check className="h-3.5 w-3.5 text-primary" />}
                    </DropdownMenuItem>
                  </React.Fragment>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}

        {/* Dashboard Link */}
        <div className="mb-2">
          <NavItem
            href={SIDEBAR_DASHBOARD.href}
            icon={SIDEBAR_DASHBOARD.icon}
            label={translate(SIDEBAR_DASHBOARD.labelKey)}
            collapsed={collapsed}
          />
        </div>

        {/* Dynamic Sections */}
        {filteredSections.map((section) => renderSection(section.id))}
      </nav>

      {/* Profile - Sticky Bottom */}
      <div className="shrink-0 border-t border-sidebar-foreground/20 px-2 py-3 space-y-1">
        <ThemeToggle collapsed={collapsed} />
        <Button
          asChild
          variant="ghost"
          size="sm"
          className={`w-full text-sidebar-foreground transition-all duration-300 hover:bg-sidebar-primary/20 hover:translate-x-1 ${collapsed ? "justify-center px-2" : "justify-start gap-2"
            }`}
        >
          <Link href={SIDEBAR_PROFILE.href}>
            <SIDEBAR_PROFILE.icon className="h-4 w-4 shrink-0 text-fdh-orange" />
            {!collapsed && (
              <span className="truncate">{translate(SIDEBAR_PROFILE.labelKey)}</span>
            )}
          </Link>
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={logout}
          className={`mt-1 w-full text-sidebar-foreground transition-all duration-300 hover:bg-sidebar-primary/20 hover:translate-x-1 ${collapsed ? "justify-center px-2" : "justify-start gap-2"
            }`}
        >
          <LogOut className="h-4 w-4 shrink-0 text-fdh-orange" />
          {!collapsed && <span className="truncate">{translate("sidebar.logout")}</span>}
        </Button>
      </div>
    </aside>
  );
}
