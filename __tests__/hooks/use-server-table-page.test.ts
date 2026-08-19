import { describe, it, expect, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useServerTablePage } from "@/hooks/use-server-table-page";
import { getCurrentMonthRange } from "@/lib/utils";

describe("useServerTablePage", () => {
  it("initialises with current month date range as YYYY-MM-DD", () => {
    const { result } = renderHook(() => useServerTablePage());
    const range = getCurrentMonthRange();
    expect(result.current.tableProps.dateFrom).toBe(range.from);
    expect(result.current.tableProps.dateTo).toBe(range.to);
  });

  it("vars.dateFrom is an ISO string", () => {
    const { result } = renderHook(() => useServerTablePage());
    expect(result.current.vars.dateFrom).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("vars.dateTo ends with T23:59:59.999Z", () => {
    const { result } = renderHook(() => useServerTablePage());
    expect(result.current.vars.dateTo).toMatch(/T23:59:59\.999Z$/);
  });

  it("initialises page=1, pageSize=10, search=undefined", () => {
    const { result } = renderHook(() => useServerTablePage());
    expect(result.current.vars.page).toBe(1);
    expect(result.current.vars.pageSize).toBe(10);
    expect(result.current.vars.search).toBeUndefined();
  });

  it("respects defaultPageSize option", () => {
    const { result } = renderHook(() => useServerTablePage({ defaultPageSize: 25 }));
    expect(result.current.vars.pageSize).toBe(25);
  });

  it("onDateFromChange updates tableProps.dateFrom and resets page to 1", () => {
    const { result } = renderHook(() => useServerTablePage());
    act(() => { result.current.tableProps.onPageChange(3); });
    expect(result.current.vars.page).toBe(3);

    act(() => { result.current.tableProps.onDateFromChange("2026-01-01"); });
    expect(result.current.tableProps.dateFrom).toBe("2026-01-01");
    expect(result.current.vars.page).toBe(1);
    expect(result.current.vars.dateFrom).toBe(new Date("2026-01-01T00:00:00.000Z").toISOString());
  });

  it("onDateToChange updates tableProps.dateTo and resets page to 1", () => {
    const { result } = renderHook(() => useServerTablePage());
    act(() => { result.current.tableProps.onPageChange(2); });
    act(() => { result.current.tableProps.onDateToChange("2026-01-31"); });
    expect(result.current.tableProps.dateTo).toBe("2026-01-31");
    expect(result.current.vars.page).toBe(1);
    expect(result.current.vars.dateTo).toBe("2026-01-31T23:59:59.999Z");
  });

  it("vars.dateFrom is undefined when dateFrom is empty string", () => {
    const { result } = renderHook(() => useServerTablePage());
    act(() => { result.current.tableProps.onDateFromChange(""); });
    expect(result.current.vars.dateFrom).toBeUndefined();
  });

  it("vars.dateTo is undefined when dateTo is empty string", () => {
    const { result } = renderHook(() => useServerTablePage());
    act(() => { result.current.tableProps.onDateToChange(""); });
    expect(result.current.vars.dateTo).toBeUndefined();
  });

  it("onResetDateRange restores current month range and resets page to 1", () => {
    const { result } = renderHook(() => useServerTablePage());
    act(() => {
      result.current.tableProps.onDateFromChange("2025-01-01");
      result.current.tableProps.onPageChange(5);
    });
    act(() => { result.current.tableProps.onResetDateRange(); });
    const range = getCurrentMonthRange();
    expect(result.current.tableProps.dateFrom).toBe(range.from);
    expect(result.current.tableProps.dateTo).toBe(range.to);
    expect(result.current.vars.page).toBe(1);
  });

  it("tableProps exposes onPageChange that advances page", () => {
    const { result } = renderHook(() => useServerTablePage());
    act(() => { result.current.tableProps.onPageChange(4); });
    expect(result.current.vars.page).toBe(4);
  });

  it("tableProps exposes onPageSizeChange that resets page to 1", () => {
    const { result } = renderHook(() => useServerTablePage());
    act(() => { result.current.tableProps.onPageChange(3); });
    act(() => { result.current.tableProps.onPageSizeChange(50); });
    expect(result.current.vars.pageSize).toBe(50);
    expect(result.current.vars.page).toBe(1);
  });

  it("onSearch delegates to useServerTable — vars.search reflects query after debounce", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useServerTablePage());
    act(() => { result.current.tableProps.onSearch("alice"); });
    expect(result.current.vars.search).toBeUndefined();
    act(() => { vi.advanceTimersByTime(300); });
    expect(result.current.vars.search).toBe("alice");
    vi.useRealTimers();
  });
});
