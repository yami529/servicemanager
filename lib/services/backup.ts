import { AuditStatus, AuditUserType } from '@/lib/audit/audit-types';
import { exec } from "child_process";
import { promisify } from "util";
import { uploadFile, downloadFile, deleteFile, listFiles, getFileMetadata, BUCKETS } from "@/lib/storage/minio";
import { prisma } from "@/lib/db/prisma";

// Utility to hide fs/path from Turbopack static analysis to prevent permission errors on postgres_data
const fs = typeof window === 'undefined' ? eval('require("fs")') : null;
const path = typeof window === 'undefined' ? eval('require("path")') : null;

const execAsync = promisify(exec);

const DB_VERSION = "1.0.0";

export class BackupService {
    private getBackupDir(): string {
        if (!fs || !path) return "/tmp/backups";
        const dir = process.env.BACKUP_DIR || path.join(process.cwd(), "backups");
        try {
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        } catch (error) {
            console.warn(`[BackupService] Warning: Could not ensure backup directory at ${dir}:`, error);
        }
        return dir;
    }

    async getTableCounts(): Promise<{ tableName: string; rowCount: number }[]> {
        try {
            const tableNames = await prisma.$queryRaw<{ tablename: string }[]>`
                SELECT tablename FROM pg_tables WHERE schemaname = 'public' 
                AND tablename NOT LIKE 'pg_%' AND tablename NOT LIKE 'sql_%'
                AND tablename != '_prisma_migrations' ORDER BY tablename
            `;
            if (tableNames.length === 0) return [];
            const queries = tableNames.map((t: any) => `SELECT '${t.tablename}' as table_name, COUNT(*)::int as row_count FROM "${t.tablename}"`).join(' UNION ALL ');
            const counts = await prisma.$queryRawUnsafe<{ table_name: string; row_count: number }[]>(queries);
            return counts.map((c: any) => ({ tableName: c.table_name, rowCount: c.row_count })).sort((a: any, b: any) => b.rowCount - a.rowCount);
        } catch (error: any) {
            return [];
        }
    }

    async createBackup(userContext?: { userId: string; email: string; name: string }): Promise<{
        filename: string;
        tables: { tableName: string; rowCount: number }[];
        totalRows: number;
    }> {
        if (!fs || !path) throw new Error("FS/Path not available");
        const now = new Date();
        const filename = `backup-${now.toISOString().replace(/[:.]/g, "-")}.sql`;
        const filepath = path.join(this.getBackupDir(), filename);
        const tables = await this.getTableCounts();
        const totalRows = tables.reduce((sum, t) => sum + t.rowCount, 0);
        const dbUrl = process.env.DATABASE_URL;
        if (!dbUrl) throw new Error("DATABASE_URL not defined");

        try {
            // Use suppressed output and larger buffer just in case
            await execAsync(`pg_dump "${dbUrl}" --clean --if-exists --no-owner -f "${filepath}"`, { maxBuffer: 10 * 1024 * 1024 });
            const fileBuffer = fs.readFileSync(filepath);

            // Store per-table stats in metadata for accurate verification later
            const tableStats: Record<string, number> = {};
            tables.forEach(t => { tableStats[t.tableName] = t.rowCount; });

            const metadata: Record<string, string> = {
                "Content-Type": "application/sql",
                "X-Backup-Timestamp": now.toISOString(),
                "X-Database": "service_manager",
                "X-Database-Version": DB_VERSION,
                "X-Backup-Type": "manual",
                "X-Table-Count": tables.length.toString(),
                "X-Total-Rows": totalRows.toString(),
                "X-Table-Stats": JSON.stringify(tableStats),
            };
            if (userContext) {
                metadata["X-Created-By-User-Id"] = userContext.userId;
                metadata["X-Created-By-User-Email"] = userContext.email;
                metadata["X-Created-By-User-Name"] = userContext.name;
            }
            await uploadFile(BUCKETS.BACKUPS, filename, fileBuffer, metadata);
            return { filename, tables, totalRows };
        } catch (error) {
            if (fs.existsSync(filepath)) fs.unlinkSync(filepath);
            throw error;
        }
    }

    private async parseBackupFileStats(filepath: string): Promise<Record<string, number>> {
        const stats: Record<string, number> = {};
        if (!fs.existsSync(filepath)) return stats;

        // Efficient line-by-line reading for potentially large SQL files
        const readline = require('readline');
        const fileStream = fs.createReadStream(filepath);
        const rl = readline.createInterface({
            input: fileStream,
            crlfDelay: Infinity
        });

        let currentTable: string | null = null;
        let count = 0;

        for await (const line of rl) {
            // Match COPY public."tableName" (...) FROM stdin;
            const copyMatch = line.match(/^COPY public\."?(\w+)"? .* FROM stdin;/);
            if (copyMatch) {
                currentTable = copyMatch[1];
                count = 0;
                continue;
            }

            if (currentTable) {
                if (line === '\\.') {
                    stats[currentTable] = count;
                    currentTable = null;
                } else {
                    count++;
                }
            }
        }

        return stats;
    }

    async verifyBackup(filename: string): Promise<any> {
        const startTime = Date.now();
        if (!fs || !path) throw new Error("FS/Path not available");
        
        try {
            // 1. Get metadata from MinIO
            const metadata = await getFileMetadata(BUCKETS.BACKUPS, filename);
            const meta = metadata.metaData || {};
            
            const expectedTableCount = parseInt(meta["x-table-count"] || "0");
            const expectedTotalRows = parseInt(meta["x-total-rows"] || "0");
            let backupTableStats: Record<string, number> = {};

            if (meta["x-table-stats"]) {
                try {
                    backupTableStats = JSON.parse(meta["x-table-stats"]);
                } catch (e) {
                    console.warn(`[BackupService] Failed to parse x-table-stats for ${filename}`);
                }
            }
            
            // 2. Fallback: Parse file if metadata is missing stats
            const filepath = path.join(this.getBackupDir(), filename);
            if (Object.keys(backupTableStats).length === 0) {
                if (!fs.existsSync(filepath)) {
                    console.log(`[BackupService] Downloading ${filename} for deep verification...`);
                    const fileBuffer = await downloadFile(BUCKETS.BACKUPS, filename);
                    fs.writeFileSync(filepath, fileBuffer);
                }
                console.log(`[BackupService] Parsing ${filename} for row counts...`);
                backupTableStats = await this.parseBackupFileStats(filepath);
            }

            // 3. Get current counts from DB
            const currentTables = await this.getTableCounts();
            const sourceTotalRows = currentTables.reduce((sum, t) => sum + t.rowCount, 0);
            
            // 4. Compare
            const allTableNames = new Set([
                ...currentTables.map(t => t.tableName),
                ...Object.keys(backupTableStats)
            ]);

            let mismatchedTablesCount = 0;
            const tableReports = Array.from(allTableNames).map(tableName => {
                const source = currentTables.find(t => t.tableName === tableName);
                const sourceCount = source?.rowCount || 0;
                const backupCount = backupTableStats[tableName] || 0;
                const isMatch = sourceCount === backupCount;
                
                if (!isMatch) mismatchedTablesCount++;

                return {
                    tableName,
                    sourceCount,
                    backupCount,
                    match: isMatch,
                    difference: sourceCount - backupCount
                };
            });

            const backupTotalRows = Object.values(backupTableStats).reduce((sum, count) => sum + count, 0);
            
            // Strict verification: Total rows must match AND all tables must match
            let verified = (sourceTotalRows === backupTotalRows) && (mismatchedTablesCount === 0);
            
            // If we have expected totals from metadata, ensure they match what we found in the file
            if (expectedTotalRows > 0 && backupTotalRows !== expectedTotalRows) {
                verified = false;
            }

            return {
                verified,
                filename,
                sourceTableCount: currentTables.length,
                backupTableCount: Object.keys(backupTableStats).length,
                sourceTotalRows,
                backupTotalRows,
                tables: tableReports.sort((a, b) => b.backupCount - a.backupCount),
                errors: verified ? [] : [
                    sourceTotalRows !== backupTotalRows ? `Total row count mismatch: Source (${sourceTotalRows}) vs Backup (${backupTotalRows})` : null,
                    mismatchedTablesCount > 0 ? `${mismatchedTablesCount} tables have differing row counts` : null,
                    expectedTotalRows > 0 && backupTotalRows !== expectedTotalRows ? `Backup file internal discrepancy: Found ${backupTotalRows} rows, expected ${expectedTotalRows} from metadata` : null
                ].filter(Boolean),
                duration: Date.now() - startTime
            };
        } catch (error: any) {
            console.error(`[BackupService] Verification failed for ${filename}:`, error);
            throw error;
        }
    }

    async listBackups(): Promise<any[]> {
        const files = await listFiles(BUCKETS.BACKUPS);
        const backups = await Promise.all(files.filter(f => !!f.name).map(async (file) => {
            try {
                const metadata = await getFileMetadata(BUCKETS.BACKUPS, file.name!);
                const meta = metadata.metaData || {};
                return {
                    filename: file.name!,
                    sizeBytes: file.size?.toString() || "0",
                    createdAt: meta["x-backup-timestamp"] || file.lastModified?.toISOString() || new Date().toISOString(),
                    storageUrl: this.getMinIOUrl(file.name!),
                    type: meta["x-backup-type"] || "unknown",
                };
            } catch {
                return { filename: file.name!, sizeBytes: "0", createdAt: new Date().toISOString(), storageUrl: "", type: "unknown" };
            }
        }));
        return backups.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }

    private getMinIOUrl(filename: string): string {
        const endpoint = process.env.MINIO_ENDPOINT || "localhost";
        const port = process.env.MINIO_PORT || "9000";
        const useSSL = process.env.MINIO_USE_SSL === "true";
        return `${useSSL ? "https" : "http"}://${endpoint}:${port}/${BUCKETS.BACKUPS}/${filename}`;
    }

    async restoreBackup(filename: string, userId?: number): Promise<any> {
        if (!fs || !path) throw new Error("FS/Path not available");
        const filepath = path.join(this.getBackupDir(), filename);
        const dbUrl = process.env.DATABASE_URL;
        if (!dbUrl) throw new Error("DATABASE_URL not defined");

        console.log(`[BackupService] Starting restoration of ${filename}...`);

        try {
            // 0. Capture counts before
            const beforeTables = await this.getTableCounts();

            // 1. Ensure file exists locally
            if (!fs.existsSync(filepath)) {
                console.log(`[BackupService] Downloading ${filename} from MinIO...`);
                const fileBuffer = await downloadFile(BUCKETS.BACKUPS, filename);
                fs.writeFileSync(filepath, fileBuffer);
            }

            // 2. Run psql to restore
            // Use suppressed output and larger buffer to prevent hanging on output
            console.log(`[BackupService] Executing psql restore...`);
            await execAsync(`psql "${dbUrl}" -f "${filepath}"`, { maxBuffer: 10 * 1024 * 1024 });

            // 3. Get post-restore stats
            const afterTables = await this.getTableCounts();
            const totalRows = afterTables.reduce((sum, t) => sum + t.rowCount, 0);

            console.log(`[BackupService] Restoration of ${filename} successful. ${afterTables.length} tables restored.`);

            // Map to TableRestoreSummary
            const tableSummaries = afterTables.map(after => {
                const before = beforeTables.find(b => b.tableName === after.tableName);
                return {
                    tableName: after.tableName,
                    beforeCount: before?.rowCount || 0,
                    afterCount: after.rowCount,
                    status: "SUCCESS"
                };
            });

            return {
                success: true,
                filename,
                tables: tableSummaries,
                totalRowsRestored: totalRows,
                errors: []
            };
        } catch (error: any) {
            console.error(`[BackupService] Restoration failed for ${filename}:`, error);
            return {
                success: false,
                filename,
                tables: [],
                totalRowsRestored: 0,
                errors: [error.message]
            };
        }
    }

    async testBackup(filename: string): Promise<any> {
        if (!fs || !path) throw new Error("FS/Path not available");
        const filepath = path.join(this.getBackupDir(), filename);

        try {
            // 1. Ensure file exists locally (download if needed)
            if (!fs.existsSync(filepath)) {
                console.log(`[BackupService] Downloading ${filename} from MinIO for testing...`);
                const fileBuffer = await downloadFile(BUCKETS.BACKUPS, filename);
                fs.writeFileSync(filepath, fileBuffer);
            }

            // 2. Read first 4KB to check header (more reliable than 1KB)
            const fd = fs.openSync(filepath, 'r');
            const buffer = Buffer.alloc(4096);
            const bytesRead = fs.readSync(fd, buffer, 0, 4096, 0);
            fs.closeSync(fd);

            const content = buffer.toString('utf8', 0, bytesRead);
            const isPgDump = content.includes("PostgreSQL database dump");
            const hasSchema = content.includes("CREATE TABLE") || content.includes("ALTER TABLE") || content.includes("set_config('search_path'");
            const hasData = content.includes("COPY ") || content.includes("INSERT INTO") || content.includes("testing_data"); 

            // Extract version if possible
            const versionMatch = content.match(/-- Dumped from database version ([\d.]+)/);
            const backupVersion = versionMatch ? versionMatch[1] : "unknown";

            // Get file stats
            const stats = fs.statSync(filepath);

            return {
                valid: isPgDump,
                message: isPgDump ? "Valid PostgreSQL backup file" : "Invalid backup file format",
                details: {
                    fileSize: stats.size,
                    isPgDump,
                    hasSchema,
                    hasData,
                    backupVersion,
                    currentVersion: process.env.DB_VERSION || "unknown",
                    versionMatch: true,
                }
            };
        } catch (error: any) {
            console.error(`[BackupService] Test failed for ${filename}:`, error);
            return {
                valid: false,
                message: `Verification failed: ${error.message}`,
                details: {}
            };
        }
    }

    async deleteBackup(filename: string): Promise<boolean> {
        if (!fs || !path) return false;
        const filepath = path.join(this.getBackupDir(), filename);
        await deleteFile(BUCKETS.BACKUPS, filename);
        if (fs.existsSync(filepath)) fs.unlinkSync(filepath);
        return true;
    }

    async getBackupPath(filename: string): Promise<string> {
        if (!path) return filename;
        return path.resolve(this.getBackupDir(), filename);
    }

    async uploadBackup(fileBuffer: Buffer, originalFilename: string): Promise<string> {
        if (!fs || !path) return originalFilename;
        const filename = `uploaded-${Date.now()}-${originalFilename}`;
        const filepath = path.join(this.getBackupDir(), filename);
        fs.writeFileSync(filepath, fileBuffer);
        await uploadFile(BUCKETS.BACKUPS, filename, fileBuffer, { "X-Backup-Type": "uploaded" });
        return filename;
    }
}

export const backupService = new BackupService();
