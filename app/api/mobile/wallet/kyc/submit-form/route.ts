import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';

/**
 * POST /api/mobile/wallet/kyc/submit-form
 * Submit form responses for a KYC extra requirement
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { userId, formId, responses } = body;

    if (!userId || !formId || !responses) {
      return NextResponse.json(
        { error: 'userId, formId, and responses are required' },
        { status: 400 }
      );
    }

    const mobileUserId = parseInt(userId, 10);
    if (isNaN(mobileUserId)) {
      return NextResponse.json(
        { error: 'Invalid userId' },
        { status: 400 }
      );
    }

    // Verify user exists and is a WALLET user
    const user = await prisma.mobileUser.findFirst({
      where: {
        id: mobileUserId,
        context: 'WALLET',
      },
    });

    if (!user) {
      return NextResponse.json(
        { error: 'Wallet user not found' },
        { status: 404 }
      );
    }

    // Get the user's KYC record with current tier
    const kyc = await prisma.mobileUserKYC.findUnique({
      where: { mobileUserId },
      include: {
        walletTier: {
          include: {
            extraRequirements: true,
          },
        },
      },
    });

    if (!kyc) {
      return NextResponse.json(
        { error: 'KYC record not found' },
        { status: 404 }
      );
    }

    // Verify the form is an extra requirement for the current tier
    const isRequiredForm = kyc.walletTier?.extraRequirements.some(
      (req) => req.formId === formId
    );

    if (!isRequiredForm) {
      return NextResponse.json(
        { error: 'Form is not an extra requirement for the current tier' },
        { status: 400 }
      );
    }

    // Get the form to capture its current updatedAt
    const form = await prisma.form.findUnique({
      where: { id: formId },
    });

    if (!form) {
      return NextResponse.json(
        { error: 'Form not found' },
        { status: 404 }
      );
    }

    // Upsert the form submission
    await prisma.mobileUserKYCFormSubmission.upsert({
      where: {
        mobileUserKYCId_formId: {
          mobileUserKYCId: kyc.id,
          formId: formId,
        },
      },
      create: {
        mobileUserKYCId: kyc.id,
        formId: formId,
        responses: responses,
        formUpdatedAt: form.updatedAt,
      },
      update: {
        responses: responses,
        formUpdatedAt: form.updatedAt,
      },
    });

    // Fetch updated submissions
    const submissions = await prisma.mobileUserKYCFormSubmission.findMany({
      where: { mobileUserKYCId: kyc.id },
      include: { form: true },
      orderBy: { createdAt: 'asc' },
    });

    return NextResponse.json({
      success: true,
      message: 'Form submitted successfully',
      submissions: submissions.map((s) => ({
        id: s.id,
        formId: s.formId,
        formName: s.form?.name || 'Unknown Form',
        responses: s.responses,
        isStale: new Date(s.form.updatedAt).getTime() > new Date(s.formUpdatedAt).getTime(),
        submittedAt: s.createdAt,
      })),
    });
  } catch (error: any) {
    console.error('Error submitting KYC form:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to submit form' },
      { status: 500 }
    );
  }
}
