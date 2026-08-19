/**
 * Audit Log GraphQL Resolvers
 * 
 * Provides queries for viewing audit logs stored in MongoDB.
 */

import { mongoClient } from "@/lib/db/mongodb-client";
import type { AuditEventType } from "@/lib/audit/audit-types";
import { internal } from "@/lib/graphql/errors";

interface AuditLogQueryArgs {
    limit?: number;
    offset?: number;
    eventType?: string;
    status?: string;
    userId?: number;
    search?: string;
    startDate?: string;
    endDate?: string;
}

interface AuditLogDocument {
    _id: string;
    eventType: AuditEventType;
    timestamp: Date;
    userId?: number;
    username?: string;
    userType?: string;
    action?: string;
    entityType?: string;
    entityId?: string;
    entityName?: string;
    status?: string;
    details?: Record<string, unknown>;
    ipAddress?: string;
    deviceId?: string;
    source?: string;
}

export const auditLogResolvers = {
    Query: {
        async auditLogs(
            _parent: unknown,
            args: AuditLogQueryArgs,
            context: any
        ) {
            const limit = args.limit || 50;
            const offset = args.offset || 0;

            try {
                const collection = await mongoClient.getCollection("audit_logs");

                if (!collection) {
                    internal("Unable to connect to audit logs database");
                }

                // Build query filter
                const filter: Record<string, unknown> = {};

                if (args.eventType) {
                    filter.eventType = args.eventType;
                }

                if (args.status) {
                    filter.status = args.status;
                }

                if (args.userId) {
                    filter.userId = args.userId;
                }

                if (args.search) {
                    filter.$or = [
                        { action: { $regex: args.search, $options: "i" } },
                        { entityName: { $regex: args.search, $options: "i" } },
                        { username: { $regex: args.search, $options: "i" } },
                        { entityId: { $regex: args.search, $options: "i" } },
                    ];
                }

                if (args.startDate || args.endDate) {
                    filter.timestamp = {};
                    if (args.startDate) {
                        (filter.timestamp as Record<string, unknown>).$gte = new Date(args.startDate);
                    }
                    if (args.endDate) {
                        (filter.timestamp as Record<string, unknown>).$lte = new Date(args.endDate);
                    }
                }

                // Execute query
                const [logs, total] = await Promise.all([
                    collection
                        .find(filter)
                        .sort({ timestamp: -1 })
                        .skip(offset)
                        .limit(limit)
                        .toArray(),
                    collection.countDocuments(filter),
                ]);

                return {
                    logs: logs.map((log) => ({
                        id: (log as any)._id.toString(),
                        eventType: (log as any).eventType,
                        timestamp: (log as any).timestamp?.toISOString() || null,
                        userId: (log as any).userId,
                        username: (log as any).username,
                        userType: (log as any).userType,
                        action: (log as any).action,
                        entityType: (log as any).entityType,
                        entityId: (log as any).entityId,
                        entityName: (log as any).entityName,
                        status: (log as any).status,
                        details: (log as any).details ? JSON.stringify((log as any).details) : null,
                        ipAddress: (log as any).ipAddress,
                        deviceId: (log as any).deviceId,
                        source: (log as any).source,
                    })),
                    total,
                };
            } catch (error) {
                console.error("Error querying audit logs:", error);
                // Return empty result if MongoDB is unavailable
                return {
                    logs: [],
                    total: 0,
                };
            }
        },

        async auditLogStats(_parent: unknown, _args: unknown, context: any) {
            try {
                const collection = await mongoClient.getCollection("audit_logs");

                if (!collection) {
                    internal("Unable to connect to audit logs database");
                }

                // Get counts by event type for today
                const today = new Date();
                today.setHours(0, 0, 0, 0);

                const [totalCount, todayCount, eventTypeCounts] = await Promise.all([
                    collection.countDocuments({}),
                    collection.countDocuments({ timestamp: { $gte: today } }),
                    collection.aggregate([
                        { $group: { _id: "$eventType", count: { $sum: 1 } } },
                        { $sort: { count: -1 } },
                        { $limit: 10 },
                    ]).toArray(),
                ]);

                return {
                    totalLogs: totalCount,
                    logsToday: todayCount,
                    topEventTypes: eventTypeCounts.map((item) => ({
                        eventType: (item as any)._id,
                        count: (item as any).count,
                    })),
                };
            } catch (error) {
                console.error("Error getting audit log stats:", error);
                return {
                    totalLogs: 0,
                    logsToday: 0,
                    topEventTypes: [],
                };
            }
        },
    },
};
