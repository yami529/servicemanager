import { GraphQLContext } from "../../context";
import { prisma } from "@/lib/db/prisma";

/**
 * Wallet Account Lookup Resolvers
 *
 * Provides account validation and holder name lookup for FDH wallet accounts
 * by querying the database for wallet users by phone number.
 *
 * Used by mobile app to validate destination wallet accounts before transfers
 * and display account holder names in the transfer confirmation dialog.
 */
export const walletAccountLookupResolvers = {
  Query: {
    /**
     * Lookup FDH wallet account details
     *
     * Validates an FDH wallet account (phone number) and returns account holder information.
     * Queries the MobileUser table for WALLET context users.
     *
     * @param phoneNumber - The FDH wallet phone number to lookup (e.g., "0999123456" or "265999123456")
     * @returns WalletAccountLookupResult with account details or error
     */
    walletAccountLookup: async (
      _: unknown,
      { phoneNumber }: { phoneNumber: string },
      context: GraphQLContext
    ) => {
      // Validate phone number format
      if (!phoneNumber || phoneNumber.trim().length < 9) {
        return {
          success: false,
          message: "Invalid phone number format",
          phoneNumber: phoneNumber,
          holderName: null,
          accountStatus: null,
        };
      }

      // Normalize phone number (remove spaces, handle country code variations)
      let cleanPhoneNumber = phoneNumber.trim().replace(/\s+/g, "");

      // Handle common Malawi phone number formats
      // Convert 0999... to 265999... or vice versa for lookup
      const phoneVariants: string[] = [];

      if (cleanPhoneNumber.startsWith("265")) {
        phoneVariants.push(cleanPhoneNumber);
        phoneVariants.push("0" + cleanPhoneNumber.substring(3));
        phoneVariants.push("+265" + cleanPhoneNumber.substring(3));
      } else if (cleanPhoneNumber.startsWith("+265")) {
        phoneVariants.push(cleanPhoneNumber.substring(1));
        phoneVariants.push("0" + cleanPhoneNumber.substring(4));
        phoneVariants.push(cleanPhoneNumber);
      } else if (cleanPhoneNumber.startsWith("0")) {
        phoneVariants.push(cleanPhoneNumber);
        phoneVariants.push("265" + cleanPhoneNumber.substring(1));
        phoneVariants.push("+265" + cleanPhoneNumber.substring(1));
      } else {
        // Assume it's without prefix, try all
        phoneVariants.push(cleanPhoneNumber);
        phoneVariants.push("0" + cleanPhoneNumber);
        phoneVariants.push("265" + cleanPhoneNumber);
        phoneVariants.push("+265" + cleanPhoneNumber);
      }

      try {
        // Find wallet user by phone number (try all variants)
        const walletUser = await prisma.mobileUser.findFirst({
          where: {
            context: "WALLET",
            phoneNumber: {
              in: phoneVariants,
            },
          },
          include: {
            profile: true,
          },
        });

        if (!walletUser) {
          return {
            success: false,
            message: "Wallet account not found. Please check the phone number.",
            phoneNumber: cleanPhoneNumber,
            holderName: null,
            accountStatus: null,
          };
        }

        // Check if user is active
        if (!walletUser.isActive) {
          return {
            success: false,
            message: "Wallet account is not active",
            phoneNumber: walletUser.phoneNumber || cleanPhoneNumber,
            holderName: getHolderName(walletUser),
            accountStatus: "INACTIVE",
          };
        }

        // Check if user is blocked
        if (walletUser.isBlocked) {
          return {
            success: false,
            message: "Wallet account is blocked",
            phoneNumber: walletUser.phoneNumber || cleanPhoneNumber,
            holderName: getHolderName(walletUser),
            accountStatus: "BLOCKED",
          };
        }

        const holderName = getHolderName(walletUser);

        return {
          success: true,
          message: "Wallet account found",
          phoneNumber: walletUser.phoneNumber || cleanPhoneNumber,
          holderName: holderName,
          accountStatus: "ACTIVE",
        };
      } catch (error) {
        console.error(`❌ Wallet account lookup error for ${cleanPhoneNumber}:`, error);

        return {
          success: false,
          message: "Failed to lookup wallet account. Please try again.",
          phoneNumber: cleanPhoneNumber,
          holderName: null,
          accountStatus: null,
        };
      }
    },
  },
};

/**
 * Helper function to get holder name from wallet user
 * Prioritizes profile name, falls back to username
 */
function getHolderName(walletUser: any): string | null {
  // Try profile first
  if (walletUser.profile) {
    const firstName = walletUser.profile.firstName || "";
    const lastName = walletUser.profile.lastName || "";
    const fullName = `${firstName} ${lastName}`.trim();
    if (fullName) return fullName;
  }

  // Fall back to username
  if (walletUser.username) {
    return walletUser.username;
  }

  return null;
}
