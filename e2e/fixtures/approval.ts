import { APIRequestContext } from "@playwright/test";

export interface ApprovalRequestSummary {
  id: string;
  type: string;
  status: string;
  currentLevel: number;
  requiredLevels: number;
  requestedBy: { name: string | null; email: string };
  payload?: unknown;
}

export async function graphqlRequest<T = unknown>(
  request: APIRequestContext,
  query: string,
  variables?: Record<string, unknown>
): Promise<{ data?: T; errors?: unknown[] }> {
  const response = await request.post("/api/graphql", {
    data: { query, variables },
    headers: { "Content-Type": "application/json" },
    failOnStatusCode: false,
  });

  return response.json() as Promise<{ data?: T; errors?: unknown[] }>;
}

export async function findApprovalRequestsByMaker(
  request: APIRequestContext,
  makerEmail: string,
  type?: string
): Promise<ApprovalRequestSummary[]> {
  const result = await graphqlRequest<{ approvalRequests: { requests: ApprovalRequestSummary[] } }>(
    request,
    `
      query ApprovalRequests($type: ApprovalRequestType) {
        approvalRequests(type: $type, limit: 50, offset: 0) {
          requests {
            id
            type
            status
            currentLevel
            requiredLevels
            requestedBy { name email }
            payload
          }
          total
        }
      }
    `,
    type ? { type } : {}
  );

  const requests = result.data?.approvalRequests?.requests ?? [];
  return requests.filter(
    (r) => r.requestedBy.email.toLowerCase() === makerEmail.toLowerCase()
  );
}

export async function findMyApprovalRequestsByType(
  request: APIRequestContext,
  type: string
): Promise<ApprovalRequestSummary[]> {
  const result = await graphqlRequest<{ myApprovalRequests: ApprovalRequestSummary[] }>(
    request,
    `
      query MyApprovalRequests {
        myApprovalRequests {
          id
          type
          status
          currentLevel
          requiredLevels
          requestedBy { name email }
          payload
        }
      }
    `
  );

  const requests = result.data?.myApprovalRequests ?? [];
  return requests.filter((r) => r.type === type);
}

export async function approveRequestById(
  request: APIRequestContext,
  requestId: string,
  note = "E2E approval"
): Promise<ApprovalRequestSummary> {
  const result = await graphqlRequest<{ approveRequest: ApprovalRequestSummary }>(
    request,
    `
      mutation ApproveRequest($id: ID!, $note: String) {
        approveRequest(id: $id, note: $note) {
          id
          type
          status
          currentLevel
          requiredLevels
          requestedBy { name email }
        }
      }
    `,
    { id: requestId, note }
  );

  if (result.errors && result.errors.length > 0) {
    throw new Error(
      `Failed to approve request ${requestId}: ${JSON.stringify(result.errors)}`
    );
  }

  if (!result.data?.approveRequest) {
    throw new Error(`approveRequest returned no data for ${requestId}`);
  }

  return result.data.approveRequest;
}
