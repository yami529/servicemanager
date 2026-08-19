import { describe, it, expect } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useDisplayData } from "@/hooks/use-display-data";

describe("useDisplayData", () => {
  it("starts empty and hasData=false", () => {
    const { result } = renderHook(() => useDisplayData(undefined));
    expect(result.current.data).toEqual([]);
    expect(result.current.hasData).toBe(false);
  });

  it("updates when source arrives", () => {
    const { result, rerender } = renderHook(
      ({ source }) => useDisplayData(source),
      { initialProps: { source: undefined as string[] | undefined } }
    );
    act(() => {
      rerender({ source: ["a", "b"] });
    });
    expect(result.current.data).toEqual(["a", "b"]);
    expect(result.current.hasData).toBe(true);
  });

  it("preserves old data when source goes undefined", () => {
    const { result, rerender } = renderHook(
      ({ source }) => useDisplayData(source),
      { initialProps: { source: ["a", "b"] as string[] | undefined } }
    );
    expect(result.current.data).toEqual(["a", "b"]);

    act(() => {
      rerender({ source: undefined });
    });
    expect(result.current.data).toEqual(["a", "b"]);
    expect(result.current.hasData).toBe(true);
  });

  it("updates when new source arrives after being undefined", () => {
    const { result, rerender } = renderHook(
      ({ source }) => useDisplayData(source),
      { initialProps: { source: ["a"] as string[] | undefined } }
    );

    act(() => {
      rerender({ source: undefined });
    });
    expect(result.current.data).toEqual(["a"]);

    act(() => {
      rerender({ source: ["x", "y"] });
    });
    expect(result.current.data).toEqual(["x", "y"]);
    expect(result.current.hasData).toBe(true);
  });
});
