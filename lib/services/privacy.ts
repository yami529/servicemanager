import { BUCKETS, uploadFile, listFiles, getFileMetadata, downloadFile } from "@/lib/storage/minio";
import { PushNotificationService } from "./push-notification";
import { prisma } from "@/lib/db/prisma";

export interface PrivacyPolicy {
    id: string; // filename
    filename: string;
    url: string;
    sizeBytes: string;
    createdAt: string;
    createdBy: {
        name: string;
        email: string;
    } | null;
    isPublished: boolean;
    isArchived: boolean;
    publishedAt: string | null;
}

export class PrivacyService {
    /**
     * Upload new privacy policy file
     */
    async uploadPrivacy(
        fileBuffer: Buffer,
        filename: string, // should be original filename
        userContext: { name: string; email: string }
    ): Promise<PrivacyPolicy> {
        const now = new Date();
        const isoTimestamp = now.toISOString();
        // Unique filename to prevent overwrites, but keeping original name part
        const uniqueFilename = `${now.getTime()}-${filename}`;

        const metadata = {
            "Content-Type": "application/pdf",
            "X-Created-At": isoTimestamp,
            "X-Created-By-Name": userContext.name,
            "X-Created-By-Email": userContext.email,
            "X-Is-Published": "false",
        };

        const result = await uploadFile(
            BUCKETS.PRIVACY_POLICY,
            uniqueFilename,
            fileBuffer,
            metadata
        );

        return {
            id: uniqueFilename,
            filename: uniqueFilename,
            url: result.url,
            sizeBytes: fileBuffer.length.toString(),
            createdAt: isoTimestamp,
            createdBy: userContext,
            isPublished: false,
            isArchived: false,
            publishedAt: null,
        };
    }

    /**
     * Publish a specific version of privacy policy
     */
    async publishPrivacy(id: string): Promise<PrivacyPolicy> {
        const files = await this.listPrivacy();
        const target = files.find(f => f.id === id);
        if (!target) throw new Error("File not found");
        if (target.isArchived) throw new Error("Cannot publish an archived version");

        // Update the "published" pointer and history
        let manifest: { publishedId: string; publishedAt: string; history: string[] } = {
            publishedId: id,
            publishedAt: new Date().toISOString(),
            history: []
        };

        try {
            const manifestBuffer = await downloadFile(BUCKETS.PRIVACY_POLICY, "published-manifest.json");
            const oldManifest = JSON.parse(manifestBuffer.toString());

            // Collect all previously published IDs into history
            const history = new Set<string>(oldManifest.history || []);
            if (oldManifest.publishedId && oldManifest.publishedId !== id) {
                history.add(oldManifest.publishedId);
            }
            manifest.history = Array.from(history);
        } catch (e) {
            // Manifest might not exist yet
        }

        await uploadFile(
            BUCKETS.PRIVACY_POLICY,
            "published-manifest.json",
            Buffer.from(JSON.stringify(manifest)),
            { "Content-Type": "application/json" }
        );

        // Broadcast notification
        const activeUsers = await prisma.mobileUser.findMany({
            where: { isActive: true }
        });

        for (const user of activeUsers) {
            // Fire and forget
            PushNotificationService.sendPrivacyPolicyUpdatedNotification(
                Number(user.id),
                target.filename
            ).catch(err => console.error(`Failed to notify user ${user.id}:`, err));
        }

        return {
            ...target,
            isPublished: true,
            isArchived: false,
            publishedAt: manifest.publishedAt
        };
    }

    /**
     * Get the currently active privacy policy file
     */
    async getLatestPrivacy(): Promise<{ buffer: Buffer; filename: string } | null> {
        try {
            const manifestBuffer = await downloadFile(BUCKETS.PRIVACY_POLICY, "published-manifest.json");
            const manifest = JSON.parse(manifestBuffer.toString());
            const publishedId = manifest.publishedId;

            if (!publishedId) return null;

            const buffer = await downloadFile(BUCKETS.PRIVACY_POLICY, publishedId);
            return { buffer, filename: publishedId };
        } catch (e) {
            console.error("Failed to get latest privacy policy:", e);
            return null;
        }
    }

    /**
     * List all privacy policy files
     */
    async listPrivacy(): Promise<PrivacyPolicy[]> {
        const rawFiles = await listFiles(BUCKETS.PRIVACY_POLICY);

        // Get manifest to know which is published
        let publishedId: string | null = null;
        let publishedAt: string | null = null;
        let history: string[] = [];

        try {
            const hasManifest = rawFiles.some(f => f.name === "published-manifest.json");
            if (hasManifest) {
                const manifestBuffer = await downloadFile(BUCKETS.PRIVACY_POLICY, "published-manifest.json");
                const manifest = JSON.parse(manifestBuffer.toString());
                publishedId = manifest.publishedId;
                publishedAt = manifest.publishedAt;
                history = manifest.history || [];
            }
        } catch (e) {
            // Manifest might not exist yet, ignoring error
        }

        const policies: PrivacyPolicy[] = [];

        for (const file of rawFiles) {
            if (!file.name || file.name === "published-manifest.json") continue;

            let createdBy = null;
            let createdAt = file.lastModified?.toISOString() || new Date().toISOString();

            // Try to get metadata
            try {
                const metadata = await getFileMetadata(BUCKETS.PRIVACY_POLICY, file.name);
                const meta = metadata.metaData || {};

                createdAt = meta["x-created-at"] || createdAt;
                if (meta["x-created-by-name"] || meta["x-created-by-email"]) {
                    createdBy = {
                        name: meta["x-created-by-name"] || "Unknown",
                        email: meta["x-created-by-email"] || ""
                    };
                }
            } catch (e) {
                console.warn(`Failed to get metadata for ${file.name}`, e);
            }

            const isPublished = file.name === publishedId;
            const isArchived = history.includes(file.name);

            policies.push({
                id: file.name,
                filename: file.name,
                url: `/api/privacy/${file.name}`,
                sizeBytes: file.size?.toString() || "0",
                createdAt,
                createdBy,
                isPublished,
                isArchived,
                publishedAt: isPublished ? publishedAt : null
            });
        }

        return policies.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
}

export const privacyService = new PrivacyService();
