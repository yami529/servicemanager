import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import {
  verifyThirdPartyRequest,
  logThirdPartyAccess,
} from "@/lib/middleware/verify-third-party-token";
import { getQueryParam } from "@/lib/third-party/payload-normalizer";

/**
 * GET /api/registrations/status?customer_number=XXX
 * OR
 * GET /api/registrations/status?phone_number=XXX
 * 
 * Third-party endpoint to check registration request status
 * Requires valid JWT Bearer token with registrations:read permission
 */
export async function GET(request: NextRequest) {
  const startTime = Date.now();

  // Verify third-party token
  const auth = await verifyThirdPartyRequest(request, ["registrations:read"]);

  if (!auth.authorized) {
    return auth.response;
  }

  try {
    const { searchParams } = new URL(request.url);
    const customerNumber = getQueryParam(searchParams, "customerNumber");
    const phoneNumber = getQueryParam(searchParams, "phoneNumber");

    // Validate that at least one search parameter is provided
    if (!customerNumber && !phoneNumber) {
      logThirdPartyAccess(
        auth.clientId!,
        null,
        request,
        400,
        Date.now() - startTime
      ).catch(console.error);
      return NextResponse.json(
        {
          success: false,
          error: "Either customerNumber or phoneNumber is required",
        },
        {
          status: 400,
          headers: {
            "Deprecation": "true",
            "Sunset": "2027-01-01",
            "Link": '</api/users>; rel="successor-version"',
          },
        }
      );
    }

    // Build query conditions
    const where: any = {};
    if (customerNumber) {
      where.customerNumber = customerNumber;
    } else if (phoneNumber) {
      where.phoneNumber = phoneNumber;
    }

    // Find the most recent registration request
    const registration = await prisma.requestedRegistration.findFirst({
      where,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        status: true,
        customerNumber: true,
        phoneNumber: true,
        firstName: true,
        lastName: true,
        emailAddress: true,
        createdAt: true,
        processedAt: true,
        errorMessage: true,
        notes: true,
        processLog: true,
        mobileUser: {
          select: {
            id: true,
            username: true,
            isActive: true,
          },
        },
      },
    });

    if (!registration) {
      logThirdPartyAccess(
        auth.clientId!,
        null,
        request,
        404,
        Date.now() - startTime
      ).catch(console.error);
      return NextResponse.json(
        {
          success: false,
          error: "No registration request found",
          message: "No registration request found for the provided criteria",
        },
        {
          status: 404,
          headers: {
            "Deprecation": "true",
            "Sunset": "2027-01-01",
            "Link": '</api/users>; rel="successor-version"',
          },
        }
      );
    }

    // Build response based on status
    const response: any = {
      success: true,
      data: {
        registrationId: registration.id,
        status: registration.status,
        customerNumber: registration.customerNumber,
        phoneNumber: registration.phoneNumber,
        createdAt: registration.createdAt,
        processedAt: registration.processedAt,
      },
    };

    // Add status-specific information
    switch (registration.status) {
      case "PENDING":
        response.message = "Registration request is pending processing";
        response.data.estimatedCompletion = "Processing typically takes 1-2 minutes";
        break;

      case "APPROVED":
        response.message = "Registration validated successfully. User creation in progress.";
        response.data.userId = registration.mobileUser?.id;
        response.data.username = registration.mobileUser?.username;
        if (registration.notes) {
          response.data.notes = registration.notes;
        }
        break;

      case "COMPLETED":
        response.message = "Registration completed successfully";
        response.data.userId = registration.mobileUser?.id;
        response.data.username = registration.mobileUser?.username;
        response.data.isActive = registration.mobileUser?.isActive;
        if (registration.notes) {
          response.data.notes = registration.notes;
        }
        break;

      case "FAILED":
        response.success = false;
        response.message = "Registration validation failed";
        response.data.error = registration.errorMessage || "Validation failed";
        response.data.canRetry = true;
        break;

      case "DUPLICATE":
        response.message = "User already exists with this information";
        response.data.userId = registration.mobileUser?.id;
        response.data.username = registration.mobileUser?.username;
        response.data.error = registration.errorMessage;
        break;

      default:
        response.message = `Registration status: ${registration.status}`;
    }

    // Add process log if available (for debugging/transparency)
    if (registration.processLog && Array.isArray(registration.processLog)) {
      response.data.processStages = registration.processLog.map((stage: any) => ({
        stage: stage.stage,
        status: stage.status,
        timestamp: stage.timestamp,
        details: stage.details,
      }));
    }

    logThirdPartyAccess(
      auth.clientId!,
      null,
      request,
      response.success ? 200 : 400,
      Date.now() - startTime
    ).catch(console.error);

    return NextResponse.json(response, {
      status: response.success ? 200 : 400,
      headers: {
        "Deprecation": "true",
        "Sunset": "2027-01-01",
        "Link": '</api/users>; rel="successor-version"',
      },
    });
  } catch (error) {
    console.error("Error checking registration status:", error);

    // Log error access
    const responseTime = Date.now() - startTime;
    logThirdPartyAccess(
      auth.clientId!,
      null,
      request,
      500,
      responseTime,
      error instanceof Error ? error.message : "Unknown error"
    ).catch(console.error);

    return NextResponse.json(
      {
        success: false,
        error: "Failed to check registration status",
        message: "An internal error occurred while checking the registration status",
      },
      {
        status: 500,
        headers: {
          "Deprecation": "true",
          "Sunset": "2027-01-01",
          "Link": '</api/users>; rel="successor-version"',
        },
      }
    );
  }
}
