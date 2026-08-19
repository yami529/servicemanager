import {
  queryRegisteredCustomers,
  queryRegisteredCustomersByDate,
  queryRegisteredCustomersGroupedByBranch,
  queryRegisteredCustomersByBranch,
  queryRegisteredCustomersByOpeningDate,
  queryRegistrationsByBranch,
} from './registrations'
import {
  queryFtReport,
  queryTransactionalSummary,
  queryTransactionsByDate,
  queryTransactionsByCategory,
  queryTransactionsByCategoryDate,
  queryTransactionsByDescriptionDate,
  queryTransactionTrends,
} from './transactions'
import { queryExceptionsLog, queryFailedTransactions } from './exceptions'
import { queryLockedUsers } from './locked-users'

export async function runReport(
  slug: string,
  params: any
): Promise<{ rows: any[]; total: number }> {
  switch (slug) {
    case 'exceptions-log':
      return queryExceptionsLog(params)
    case 'locked-users':
      return queryLockedUsers(params)
    case 'failed-transactions':
      return queryFailedTransactions(params)
    case 'registrations-by-branch':
      return queryRegistrationsByBranch(params)
    case 'ft-report':
      return queryFtReport(params)
    case 'registered-customers':
      return queryRegisteredCustomers(params)
    case 'registered-customers-by-date':
      return queryRegisteredCustomersByDate(params)
    case 'registered-customers-grouped-by-branch':
      return queryRegisteredCustomersGroupedByBranch(params)
    case 'registered-customers-by-branch':
      return queryRegisteredCustomersByBranch(params)
    case 'registered-customers-by-opening-date':
      return queryRegisteredCustomersByOpeningDate(params)
    case 'transactional-summary':
      return queryTransactionalSummary(params)
    case 'transactions-by-date':
      return queryTransactionsByDate(params)
    case 'transactions-by-category':
      return queryTransactionsByCategory(params)
    case 'transactions-by-category-date':
      return queryTransactionsByCategoryDate(params)
    case 'transactions-by-description-date':
      return queryTransactionsByDescriptionDate(params)
    case 'transaction-trends':
      return queryTransactionTrends(params)
    default:
      throw new Error(`Unknown report slug: ${slug}`)
  }
}

export async function runReportForExport(slug: string, params: any): Promise<any[]> {
  const { rows } = await runReport(slug, { ...params, page: 1, pageSize: params.take })
  return rows
}
