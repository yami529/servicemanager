import { GraphQLContext } from "../../context";
import { getActiveCoreService } from "@/lib/services/core-banking";

/**
 * Bank Account Lookup Resolvers
 *
 * Provides account validation and holder name lookup for FDH bank accounts
 * by calling T24 ESB directly.
 *
 * Used by mobile app to validate destination accounts before transfers
 * and display account holder names in the transfer form.
 */
export const bankAccountLookupResolvers = {
  Query: {
    /**
     * Lookup FDH bank account details
     *
     * Validates an FDH bank account number and returns account holder information.
     * Calls T24 ESB endpoint: GET /api/esb/accounts/1.0/account/{account_number}
     *
     * @param accountNumber - The FDH bank account number to lookup (e.g., "1120000123456")
     * @returns BankAccountLookupResult with account details or error
     */
    bankAccountLookup: async (
      _: unknown,
      { accountNumber }: { accountNumber: string },
      context: GraphQLContext
    ) => {
      // Validate account number format (FDH accounts typically start with 112 or 152)
      if (!accountNumber || accountNumber.trim().length < 10) {
        return {
          success: false,
          message: "Invalid account number format",
          accountNumber: accountNumber,
          holderName: null,
          accountStatus: null,
          currency: null,
        };
      }

      const cleanAccountNumber = accountNumber.trim();

      try {
        // Call T24 ESB to get account details
        const result = await (await getActiveCoreService()).getFormattedDetails(
          cleanAccountNumber
        );

        if (!result.ok || !result.data) {
          return {
            success: false,
            message: result.error || "Account not found or invalid",
            accountNumber: cleanAccountNumber,
            holderName: null,
            accountStatus: null,
            currency: null,
          };
        }

        const accountData = result.data;

        // Check if account is active
        const isActive = accountData.accountStatus?.toUpperCase() === "ACTIVE" ||
                        accountData.accountStatus?.toUpperCase() === "OPEN";

        if (!isActive) {
          return {
            success: false,
            message: `Account is not active (status: ${accountData.accountStatus || "unknown"})`,
            accountNumber: cleanAccountNumber,
            holderName: accountData.holderName || null,
            accountStatus: accountData.accountStatus || null,
            currency: accountData.currency || null,
          };
        }

        return {
          success: true,
          message: "Account found",
          accountNumber: accountData.accountNumber,
          holderName: accountData.holderName,
          accountStatus: accountData.accountStatus,
          currency: accountData.currency,
          categoryId: accountData.categoryId,
          categoryName: accountData.categoryName,
        };
      } catch (error) {
        console.error(`❌ Bank account lookup error for ${cleanAccountNumber}:`, error);

        return {
          success: false,
          message: "Failed to lookup account. Please try again.",
          accountNumber: cleanAccountNumber,
          holderName: null,
          accountStatus: null,
          currency: null,
        };
      }
    },
  },
};
