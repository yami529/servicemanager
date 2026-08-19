import { useState, useEffect, useRef } from "react";

export interface ServerTableVars {
  page: number;
  pageSize: number;
  search: string | undefined;
}

export interface ServerTableProps {
  onSearch: (query: string) => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}

export function useServerTable(defaultPageSize = 10): {
  vars: ServerTableVars;
  tableProps: ServerTableProps;
  search: string;
} {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const isMounted = useRef(false);

  useEffect(() => {
    if (!isMounted.current) {
      isMounted.current = true;
      return;
    }
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const handlePageSizeChange = (size: number) => {
    setPageSize(size);
    setPage(1);
  };

  if (defaultPageSize < 1) throw new Error("useServerTable: defaultPageSize must be >= 1");

  return {
    vars: {
      page,
      pageSize,
      search: debouncedSearch || undefined,
    },
    tableProps: {
      onSearch: setSearch,
      onPageChange: setPage,
      onPageSizeChange: handlePageSizeChange,
    },
    search,
  };
}
