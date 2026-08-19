import { useQuery, gql } from "@apollo/client";
import { useMemo, useCallback } from "react";

const MY_PERMISSIONS_QUERY = gql`
  query GetMyPermissions {
    myPermissions {
      resource
      action
    }
  }
`;

export interface Permission {
  resource: string;
  action: string;
}

export function usePermissions() {
  const { data, loading, error } = useQuery<{ myPermissions: Permission[] }>(
    MY_PERMISSIONS_QUERY,
    {
      fetchPolicy: "cache-first",
    }
  );

  const permissionsSet = useMemo(() => {
    if (!data?.myPermissions) return new Set<string>();
    return new Set(
      data.myPermissions.map((p) => `${p.resource}:${p.action}`)
    );
  }, [data]);

  const hasPermission = useCallback((resource: string, action: string) => {
    if (loading) return false;
    // Super admin wildcard check
    if (permissionsSet.has("*:*")) return true;
    return permissionsSet.has(`${resource}:${action}`);
  }, [loading, permissionsSet]);

  const hasAnyPermission = useCallback((checks: Array<{ resource: string; action: string }>) => {
    if (loading) return false;
    if (permissionsSet.has("*:*")) return true;
    return checks.some((check) => permissionsSet.has(`${check.resource}:${check.action}`));
  }, [loading, permissionsSet]);

  return {
    hasPermission,
    hasAnyPermission,
    loading,
    error,
    permissions: data?.myPermissions || [],
  };
}
