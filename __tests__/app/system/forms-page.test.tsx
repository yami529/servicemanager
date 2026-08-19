// @vitest-environment jsdom

import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MockedProvider } from "@apollo/client/testing";
import { gql } from "@apollo/client";
import FormsPage from "@/app/(dashboard)/system/forms/page";

vi.mock("@/components/providers/i18n-provider", () => ({
  useI18n: () => ({ translate: (k: string) => k }),
}));

// The global next/navigation mock (__tests__/setup.tsx) is a plain factory
// function - it never touches React's hook dispatcher, so it can't detect
// a Rules of Hooks violation. Override it here with something that calls a
// real hook internally, so this test actually exercises the failure mode
// (calling useRouter() from inside a per-row accessor, whose call count
// changes whenever search/filtering changes the visible row count).
vi.mock("next/navigation", () => ({
  useRouter: () => {
    useState(0);
    return { push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() };
  },
  usePathname: () => "",
  useSearchParams: () => new URLSearchParams(),
}));

const FORMS_QUERY = gql`
  query Forms($isActive: Boolean, $category: String, $page: Int, $limit: Int) {
    forms(isActive: $isActive, category: $category, page: $page, limit: $limit) {
      forms {
        id
        name
        description
        category
        isActive
        version
        createdAt
        updatedAt
      }
      total
    }
  }
`;

const forms = [
  { id: "1", name: "Alice Form", description: null, category: null, isActive: true, version: 1, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" },
  { id: "2", name: "Bob Form", description: null, category: null, isActive: true, version: 1, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" },
  { id: "3", name: "Carol Form", description: null, category: null, isActive: true, version: 1, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" },
];

const mocks = [
  {
    request: {
      query: FORMS_QUERY,
      variables: { isActive: undefined, page: 1, limit: 20 },
    },
    result: {
      data: {
        forms: { forms, total: forms.length },
      },
    },
  },
];

describe("FormsPage", () => {
  it("does not crash when a search filters the row-actions column down to fewer rows", async () => {
    render(
      <MockedProvider mocks={mocks}>
        <FormsPage />
      </MockedProvider>
    );

    await waitFor(() => expect(screen.getByText("Alice Form")).toBeInTheDocument());
    expect(screen.getByText("Bob Form")).toBeInTheDocument();
    expect(screen.getByText("Carol Form")).toBeInTheDocument();

    // Filtering from 3 visible rows down to 1 changes how many times the
    // "actions" column's per-row accessor runs during DataTable's next
    // render - this must not depend on a hook being called from inside it.
    expect(() => {
      fireEvent.change(screen.getByPlaceholderText("Search forms..."), {
        target: { value: "Alice" },
      });
    }).not.toThrow();

    await waitFor(() => expect(screen.queryByText("Bob Form")).not.toBeInTheDocument());
    expect(screen.getByText("Alice Form")).toBeInTheDocument();
  });
});
