import { useQuery, gql } from "@apollo/client";
import { useMemo, useCallback } from "react";

const MY_DASHBOARD_WIDGETS_QUERY = gql`
  query GetMyDashboardWidgets {
    myDashboardWidgets
  }
`;

export function useDashboardWidgets() {
  const { data, loading, error } = useQuery<{ myDashboardWidgets: string[] }>(
    MY_DASHBOARD_WIDGETS_QUERY,
    { fetchPolicy: "cache-first" }
  );

  const widgetSet = useMemo(() => new Set(data?.myDashboardWidgets ?? []), [data]);
  const isEnabled = useCallback((key: string) => widgetSet.has(key), [widgetSet]);

  return {
    isEnabled,
    loading,
    error,
    enabledWidgets: data?.myDashboardWidgets ?? [],
  };
}
