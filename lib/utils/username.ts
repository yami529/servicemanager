import { PrismaClient, Prisma } from "@prisma/client";

/**
 * Generate a base username from registration data
 * Pattern: firstname + first letter of lastname + last 4 digits of phone (all lowercase)
 */
export function generateBaseUsername(
  firstName: string | null,
  lastName: string | null,
  phoneNumber: string | null
): string {
  // Get base name (firstname + first letter of lastname)
  let username = "";

  if (firstName) {
    // Remove spaces and convert to lowercase
    username = firstName.replace(/\s+/g, "").toLowerCase();
  } else {
    // Fallback to "user" if no first name
    username = "user";
  }

  if (lastName) {
    // Add first letter of last name (lowercase)
    username += lastName.charAt(0).toLowerCase();
  }

  // Get last 4 digits (from phone or random)
  let digits = "";
  if (phoneNumber && phoneNumber.length >= 4) {
    // Extract last 4 digits from phone number
    digits = phoneNumber.replace(/\D/g, "").slice(-4);
  }

  if (digits.length < 4) {
    // Generate random 4 digits if phone not available or too short
    digits = Math.floor(1000 + Math.random() * 9000).toString();
  }

  return username + digits;
}

/**
 * Generate a unique username by checking the database and appending a suffix if needed
 */
export async function generateUniqueUsername(
  tx: Prisma.TransactionClient | PrismaClient,
  firstName: string | null,
  lastName: string | null,
  phoneNumber: string | null
): Promise<string> {
  const baseUsername = generateBaseUsername(firstName, lastName, phoneNumber);
  
  let username = baseUsername;
  let counter = 1;
  
  // Safety break to prevent infinite loop
  const MAX_ATTEMPTS = 100;
  
  while (counter <= MAX_ATTEMPTS) {
    const existing = await tx.mobileUser.findUnique({
      where: { username },
      select: { id: true }
    });
    
    if (!existing) {
      return username;
    }
    
    // Append counter to base username
    username = `${baseUsername}${counter}`;
    counter++;
  }
  
  // Fallback to adding more randomness if simple counter fails 100 times
  return `${baseUsername}${Math.random().toString(36).substring(2, 7)}`;
}
