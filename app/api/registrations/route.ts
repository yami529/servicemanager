import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { RegistrationStatus } from '@prisma/client';
import { autoProcessRegistration } from '@/lib/services/registration-processor';
import {
  verifyThirdPartyRequest,
  logThirdPartyAccess,
} from "@/lib/middleware/verify-third-party-token";
import { normalizeBodyToCamelCase } from "@/lib/third-party/payload-normalizer";
import { normalizePhoneNumberAsync } from "@/lib/utils/phone";

/**
 * POST /api/registrations
 * Create a new registration request (called by third-party systems or webhooks)
 * Automatically triggers processing after creation
 * Requires valid JWT Bearer token with registrations:create permission
 */
export async function POST(request: NextRequest) {
  const startTime = Date.now();

  // Verify third-party token
  const auth = await verifyThirdPartyRequest(request, ["registrations:create"]);

  if (!auth.authorized) {
    return auth.response;
  }

  try {
    const rawBody = await request.json();
    const body = normalizeBodyToCamelCase(rawBody);

    const primaryPhone = await normalizePhoneNumberAsync((body.phone ?? body.phoneNumber) as string | null | undefined);
    const { customerNumber, secondaryPhone } = body;

    console.log("📥 Received registration request:", {
      phone: primaryPhone,
      customer: customerNumber,
      source: "API"
    });

    // Extract client IP
    const sourceIp =
      request.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
      request.headers.get('x-real-ip') ||
      'unknown';

    // Validate required fields
    if (!primaryPhone || !customerNumber) {
      return NextResponse.json(
        {
          success: false,
          error: 'phone (or phoneNumber) and customerNumber are required',
          message: 'phone (or phoneNumber) and customerNumber are required',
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

    // Check for duplicate pending registration
    const existingPending = await prisma.requestedRegistration.findFirst({
      where: {
        customerNumber: String(customerNumber),
        status: RegistrationStatus.PENDING,
      },
    });

    if (existingPending) {
      return NextResponse.json(
        {
          success: false,
          error: 'Duplicate registration request',
          message: 'A pending registration already exists for this customer',
          existingRequest: {
            id: existingPending.id,
            createdAt: existingPending.createdAt,
            status: existingPending.status,
          },
        },
        {
          status: 409,
          headers: {
            "Deprecation": "true",
            "Sunset": "2027-01-01",
            "Link": '</api/users>; rel="successor-version"',
          },
        }
      );
    }

    // Create registration request
    const registration = await prisma.requestedRegistration.create({
      data: {
        sourceIp,
        requestBody: body as any,
        phoneNumber: String(primaryPhone),
        customerNumber: String(customerNumber),
        emailAddress: body.emailAddress ? String(body.emailAddress) : null,
        firstName: body.firstName ? String(body.firstName) : null,
        lastName: body.lastName ? String(body.lastName) : null,
        profileType: body.profileType ? String(body.profileType) : null,
        company: body.company ? String(body.company) : null,
        branchCode: body.branchCode ? String(body.branchCode) : null,
        createdBy: body.createdBy ? String(body.createdBy) : null,
        authorisedBy: body.authorisedBy ? String(body.authorisedBy) : null,
      },
      include: {
        mobileUser: {
          select: {
            id: true,
            username: true,
            phoneNumber: true,
            customerNumber: true,
          },
        },
      },
    });

    console.log(`📝 Registration ${registration.id} created, triggering auto-processing...`);

    // Trigger auto-processing asynchronously (don't wait for it)
    autoProcessRegistration(registration.id).catch(error => {
      console.error(`Failed to auto-process registration ${registration.id}:`, error);
    });

    // Log successful access
    const responseTime = Date.now() - startTime;
    logThirdPartyAccess(
      auth.clientId!,
      null,
      request,
      201,
      responseTime
    ).catch(console.error);

    return NextResponse.json(
      {
        success: true,
        data: registration,
        message: 'Registration request created and processing started',
      },
      {
        status: 201,
        headers: {
          "Deprecation": "true",
          "Sunset": "2027-01-01",
          "Link": '</api/users>; rel="successor-version"',
        },
      }
    );
  } catch (error) {
    console.error('Error creating registration request:', error);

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
      { error: 'Failed to create registration request' },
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

/**
 * GET /api/registrations
 * List registration requests with filters
 */
export async function GET(request: NextRequest) {
  const startTime = Date.now();

  // Verify third-party token
  const auth = await verifyThirdPartyRequest(request, ["registrations:list"]);

  if (!auth.authorized) {
    return auth.response;
  }

  try {
    const { searchParams } = new URL(request.url);

    const status = searchParams.get('status') as RegistrationStatus | null;
    const customerNumber = searchParams.get('customerNumber');
    const phoneNumber = searchParams.get('phoneNumber');
    const sourceIp = searchParams.get('sourceIp');
    const page = parseInt(searchParams.get('page') || '1');
    const pageSize = parseInt(searchParams.get('pageSize') || '20');

    const where: any = {};

    if (status) where.status = status;
    if (customerNumber) where.customerNumber = { contains: customerNumber };
    if (phoneNumber) where.phoneNumber = { contains: phoneNumber };
    if (sourceIp) where.sourceIp = { contains: sourceIp };

    const [registrations, total] = await Promise.all([
      prisma.requestedRegistration.findMany({
        where,
        include: {
          mobileUser: {
            select: {
              id: true,
              username: true,
              phoneNumber: true,
              customerNumber: true,
            },
          },
          processedByUser: {
            select: {
              id: true,
              email: true,
              name: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.requestedRegistration.count({ where }),
    ]);

    // Log successful access
    if (auth.clientId) {
      const responseTime = Date.now() - startTime;
      logThirdPartyAccess(
        auth.clientId,
        null,
        request,
        200,
        responseTime
      ).catch(console.error);
    }

    return NextResponse.json(
      {
        success: true,
        data: registrations,
        pagination: {
          page,
          pageSize,
          total,
          totalPages: Math.ceil(total / pageSize),
        },
      },
      {
        headers: {
          "Deprecation": "true",
          "Sunset": "2027-01-01",
          "Link": '</api/users>; rel="successor-version"',
        },
      }
    );
  } catch (error) {
    console.error('Error fetching registrations:', error);

    // Log error access
    if (auth.clientId) {
      const responseTime = Date.now() - startTime;
      logThirdPartyAccess(
        auth.clientId,
        null,
        request,
        500,
        responseTime,
        error instanceof Error ? error.message : "Unknown error"
      ).catch(console.error);
    }

    return NextResponse.json(
      { error: 'Failed to fetch registrations' },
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
