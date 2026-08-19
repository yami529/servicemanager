export function paginationArgs(page: number, limit: number) {
  return {
    skip: (page - 1) * limit,
    take: limit,
  };
}

export function buildPageInfo(page: number, limit: number, totalCount: number) {
  return {
    hasNextPage: page * limit < totalCount,
    hasPreviousPage: page > 1,
    currentPage: page,
    totalPages: Math.ceil(totalCount / limit),
  };
}
