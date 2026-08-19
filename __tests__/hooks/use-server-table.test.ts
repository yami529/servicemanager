import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useServerTable } from "@/hooks/use-server-table";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("useServerTable", () => {
  it("initialises with defaults", () => {
    const { result } = renderHook(() => useServerTable(20));
    expect(result.current.vars).toEqual({ page: 1, pageSize: 20, search: undefined });
    expect(result.current.search).toBe("");
  });

  it("exposes raw search value immediately", () => {
    const { result } = renderHook(() => useServerTable(20));
    act(() => { result.current.tableProps.onSearch("hello"); });
    expect(result.current.search).toBe("hello");
    expect(result.current.vars.search).toBeUndefined(); // still debounced
  });

  it("search debounces at 300ms and resets page to 1", async () => {
    const { result } = renderHook(() => useServerTable(20));
    // advance to page 2 first
    act(() => { result.current.tableProps.onPageChange(2); });
    expect(result.current.vars.page).toBe(2);

    act(() => { result.current.tableProps.onSearch("hello"); });
    expect(result.current.vars.search).toBeUndefined(); // not yet

    act(() => { vi.advanceTimersByTime(300); });
    expect(result.current.vars.search).toBe("hello");
    expect(result.current.vars.page).toBe(1); // reset
  });

  it("vars.search is undefined when blank", () => {
    const { result } = renderHook(() => useServerTable(20));
    act(() => { result.current.tableProps.onSearch(""); });
    act(() => { vi.advanceTimersByTime(300); });
    expect(result.current.vars.search).toBeUndefined();
  });

  it("changing pageSize resets page to 1", () => {
    const { result } = renderHook(() => useServerTable(20));
    act(() => { result.current.tableProps.onPageChange(3); });
    expect(result.current.vars.page).toBe(3);

    act(() => { result.current.tableProps.onPageSizeChange(50); });
    expect(result.current.vars.pageSize).toBe(50);
    expect(result.current.vars.page).toBe(1);
  });
});
