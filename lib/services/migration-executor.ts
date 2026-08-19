import { prisma } from "@/lib/db/prisma";
import { Client } from "pg";
import { pubsub, EVENTS } from "@/lib/graphql/pubsub";
import { badInput, internal } from "@/lib/graphql/errors";

export interface MigrationResult {
  ok: boolean;
  message: string;
  rowsAffected?: number;
}

export async function executeMigration(
  id: number,
  duplicateStrategy: "FAIL_ON_DUPLICATE" | "SKIP_DUPLICATES" | "UPDATE_EXISTING"
): Promise<MigrationResult> {
  const migration = await prisma.migration.findUnique({
    where: { id },
    include: { sourceConnection: true },
  });

  if (!migration) {
    return { ok: false, message: "Migration not found." };
  }

  await prisma.migration.update({
    where: { id },
    data: { status: "RUNNING" },
  });
  void pubsub.publish(EVENTS.MIGRATION_UPDATED, {});

  const sourceClient = new Client({
    host: migration.sourceConnection.host.trim(),
    port: migration.sourceConnection.port,
    user: migration.sourceConnection.username.trim(),
    password: migration.sourceConnection.password,
    database: migration.sourceConnection.database.trim(),
  });

  const targetClient = new Client({
    connectionString: process.env.DATABASE_URL,
  });

  try {
    await sourceClient.connect();
    await targetClient.connect();

    const sourceResult = await sourceClient.query(migration.sourceQuery);
    const sourceRows = sourceResult.rows;

    if (sourceRows.length === 0) {
      await prisma.migration.update({
        where: { id },
        data: {
          status: "COMPLETED",
          lastRunAt: new Date(),
          lastRunSuccess: true,
          lastRunMessage: "No rows to migrate.",
          lastRunRowsAffected: 0,
        },
      });
      void pubsub.publish(EVENTS.MIGRATION_UPDATED, {});
      return { ok: true, message: "No rows to migrate.", rowsAffected: 0 };
    }

    await targetClient.query("BEGIN");

    let rowsAffected = 0;
    let rowsSkipped = 0;
    let rowsUpdated = 0;

    // Build parameterized insert query from the template once
    const placeholderNames = (migration.targetInsertQuery.match(/{{([^}]+)}}/g) ?? []).map(
      (p) => p.slice(2, -2)
    );
    if (placeholderNames.length === 0) {
      badInput("No placeholders found in target insert query.");
    }
    const paramInsertQuery = placeholderNames.reduce(
      (q, name, i) => q.replace(new RegExp(`{{${name}}}`, "g"), `$${i + 1}`),
      migration.targetInsertQuery
    );

    // Fetch target column types so we can serialize jsonb values correctly
    const colTypeResult = await targetClient.query(
      `SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1`,
      [migration.targetTable]
    );
    const jsonCols = new Set(
      colTypeResult.rows.filter((r: { data_type: string; column_name: string }) => r.data_type === "jsonb" || r.data_type === "json").map((r: { column_name: string }) => r.column_name)
    );

    const serializeValue = (name: string, value: unknown) => {
      if (value === null || value === undefined) return null;
      if (jsonCols.has(name) && (Array.isArray(value) || (typeof value === "object"))) {
        return JSON.stringify(value);
      }
      return value;
    };

    for (const row of sourceRows) {
      const missingCols = placeholderNames.filter((name) => !(name in row));
      if (missingCols.length > 0) {
        badInput(`Source data missing columns: ${missingCols.join(", ")}`);
      }

      const insertValues = placeholderNames.map((name) => serializeValue(name, row[name]));

      await targetClient.query("SAVEPOINT before_insert");

      try {
        await targetClient.query(paramInsertQuery, insertValues);
        await targetClient.query("RELEASE SAVEPOINT before_insert");
        rowsAffected++;
      } catch (error: any) {
        await targetClient.query("ROLLBACK TO SAVEPOINT before_insert");

        if (error && typeof error.code === "string" && error.code === "23505") {
          if (duplicateStrategy === "SKIP_DUPLICATES") {
            rowsSkipped++;
            continue;
          } else if (duplicateStrategy === "UPDATE_EXISTING") {
            const tableMatch = paramInsertQuery.match(/INSERT INTO\s+(\S+)/i);
            if (!tableMatch) internal("Could not parse table name from INSERT query");
            const tableName = tableMatch![1];

            const updateCols = Object.keys(row).filter((key) => key !== "id");
            if (!updateCols.length || !row.id) {
              badInput("Cannot UPDATE: missing id or no columns to update");
            }

            const setClauses = updateCols
              .map((key, i) => {
                const ident = /[A-Z]/.test(key) ? `"${key}"` : key;
                return `${ident} = $${i + 1}`;
              })
              .join(", ");
            const updateValues = [...updateCols.map((k) => serializeValue(k, row[k])), row.id];
            const updateQuery = `UPDATE ${tableName} SET ${setClauses} WHERE id = $${updateCols.length + 1}`;

            await targetClient.query(updateQuery, updateValues);
            rowsUpdated++;
            rowsAffected++;
            continue;
          }
        }
        throw error;
      }
    }

    await targetClient.query("COMMIT");

    const successMessage =
      duplicateStrategy === "UPDATE_EXISTING" && rowsUpdated > 0
        ? `Successfully migrated ${rowsAffected} rows (${rowsUpdated} updated, ${rowsAffected - rowsUpdated} inserted).`
        : duplicateStrategy === "SKIP_DUPLICATES" && rowsSkipped > 0
          ? `Successfully migrated ${rowsAffected} rows (${rowsSkipped} skipped as duplicates).`
          : `Successfully migrated ${rowsAffected} rows.`;

    await prisma.migration.update({
      where: { id },
      data: {
        status: "COMPLETED",
        lastRunAt: new Date(),
        lastRunSuccess: true,
        lastRunMessage: successMessage,
        lastRunRowsAffected: rowsAffected,
      },
    });
    void pubsub.publish(EVENTS.MIGRATION_UPDATED, {});
    return { ok: true, message: successMessage, rowsAffected };
  } catch (error: any) {
    try {
      await targetClient.query("ROLLBACK");
    } catch {
      // ignore
    }

    const message = `Migration failed: ${error?.message ?? String(error)}`;

    await prisma.migration.update({
      where: { id },
      data: {
        status: "FAILED",
        lastRunAt: new Date(),
        lastRunSuccess: false,
        lastRunMessage: message,
      },
    });
    void pubsub.publish(EVENTS.MIGRATION_UPDATED, {});
    return { ok: false, message };
  } finally {
    try {
      await sourceClient.end();
      await targetClient.end();
    } catch {
      // ignore
    }
  }
}
