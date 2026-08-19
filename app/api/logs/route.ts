import { NextRequest, NextResponse } from 'next/server';
import { mongoClient } from '@/lib/db/mongodb-client';
import { verifyToken } from '@/lib/auth/jwt';
import type { AppLogEntry } from '@/lib/logging/types';
import { Filter } from 'mongodb';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface LogsQueryParams {
  page?: string;
  pageSize?: string;
  level?: string;
  service?: string;
  component?: string;
  requestId?: string;
  search?: string;
  startDate?: string;
  endDate?: string;
}

function getAdminId(request: NextRequest): number | null {
  try {
    const token = request.cookies.get('admin_token')?.value;
    if (!token) return null;
    const payload = verifyToken(token);
    if (payload && typeof payload.userId === 'number') {
      return payload.userId;
    }
  } catch {
    // ignore
  }
  return null;
}

export async function GET(request: NextRequest) {
  const adminId = getAdminId(request);
  if (!adminId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const searchParams = request.nextUrl.searchParams;
  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
  const pageSize = Math.min(200, Math.max(1, parseInt(searchParams.get('pageSize') || '50', 10)));
  const level = searchParams.get('level') || undefined;
  const service = searchParams.get('service') || undefined;
  const component = searchParams.get('component') || undefined;
  const requestId = searchParams.get('requestId') || undefined;
  const search = searchParams.get('search') || undefined;
  const startDate = searchParams.get('startDate') || undefined;
  const endDate = searchParams.get('endDate') || undefined;

  try {
    await mongoClient.initialize();
    const collection = mongoClient.getCollection<AppLogEntry>('app_logs');
    if (!collection) {
      return NextResponse.json({ error: 'Logging database not available' }, { status: 503 });
    }

    const filter: Filter<AppLogEntry> = {};

    if (level) filter.level = level as AppLogEntry['level'];
    if (service) filter.service = service;
    if (component) filter.component = component;
    if (requestId) filter.requestId = requestId;
    if (startDate || endDate) {
      filter.timestamp = {};
      if (startDate) filter.timestamp.$gte = new Date(startDate);
      if (endDate) filter.timestamp.$lte = new Date(endDate);
    }
    if (search) {
      filter.$text = { $search: search };
    }

    const [logs, total] = await Promise.all([
      collection
        .find(filter)
        .sort({ timestamp: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .toArray(),
      collection.countDocuments(filter),
    ]);

    return NextResponse.json({
      logs,
      total,
      page,
      pageSize,
    });
  } catch (error) {
    console.error('Failed to query app logs:', error);
    return NextResponse.json(
      { error: 'Failed to query logs' },
      { status: 500 }
    );
  }
}
