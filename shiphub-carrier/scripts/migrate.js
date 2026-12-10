
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

import { config } from '../src/config/env.js';
import { logger } from '../src/shared/logger.js';

const { Client } = pg;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '../migrations');

const MIGRATION_LOCK_ID = 781234567;

async function ensurePostgresDatabaseExists(database) {
    const adminUrl = new URL(config.postgresUri);
    adminUrl.pathname = '/postgres';

    const client = new Client({
        connectionString: adminUrl.toString(),
        application_name: 'mockcarrier-migrate-init',
        connectionTimeoutMillis: 5_000,
    });

    await client.connect();

    try {
        const result = await client.query(
            'SELECT 1 FROM pg_database WHERE datname = $1',
            [database]
        );

        if (result.rowCount === 0) {
            await client.query(`CREATE DATABASE "${database}"`);
            logger.info(`Created PostgreSQL database "${database}"`);
        }
    } finally {
        await client.end();
    }
}

/**
 * Creates the migration tracking table and handles databases
 * created with the previous `filename` column.
 */
async function ensureMigrationTable(client) {
    await client.query(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
            version VARCHAR(255) PRIMARY KEY,
            applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
    `);

    // Check whether the legacy column exists.
    const { rows } = await client.query(`
        SELECT column_name
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'schema_migrations'
          AND column_name IN ('filename', 'version');
    `);

    const columns = new Set(rows.map((row) => row.column_name));

    if (columns.has('filename') && !columns.has('version')) {
        await client.query(`
            ALTER TABLE schema_migrations
            RENAME COLUMN filename TO version;
        `);

        logger.info(
            'Migrated schema_migrations.filename to schema_migrations.version'
        );
    } else if (columns.has('filename') && columns.has('version')) {
        throw new Error(
            'schema_migrations contains both filename and version columns. ' +
            'Manual migration reconciliation is required.'
        );
    } else if (!columns.has('version')) {
        throw new Error(
            'schema_migrations does not contain a recognized tracking column'
        );
    }
}

async function runMigrations() {
    const database = config.postgres.database;

    // 1. Ensure the configured database exists.
    await ensurePostgresDatabaseExists(database);

    // 2. Connect only after database creation.
    const client = new Client({
        connectionString: config.postgresUri,
        application_name: 'mockcarrier-migrate',
    });

    await client.connect();

    let lockAcquired = false;

    try {
        logger.info(`Connected to PostgreSQL database "${database}"`);

        // Prevent concurrent migration runners.
        await client.query(
            'SELECT pg_advisory_lock($1)',
            [MIGRATION_LOCK_ID]
        );

        lockAcquired = true;

        // Create or upgrade the migration tracking table.
        await ensureMigrationTable(client);

        const { rows } = await client.query(
            'SELECT version FROM schema_migrations'
        );

        const applied = new Set(rows.map((row) => row.version));

        const files = (await fs.readdir(MIGRATIONS_DIR))
            .filter((file) => /^\d+_.+\.sql$/.test(file))
            .sort();

        for (const file of files) {
            if (applied.has(file)) {
                logger.info(`Skipping already applied: ${file}`);
                continue;
            }

            const filePath = path.resolve(MIGRATIONS_DIR, file);

            // Restore the migration directory path-traversal guard.
            if (path.dirname(filePath) !== MIGRATIONS_DIR) {
                throw new Error(
                    `Migration file is outside the migrations directory: ${file}`
                );
            }

            const sql = await fs.readFile(filePath, 'utf8');

            logger.info(`Applying migration: ${file}`);

            await client.query('BEGIN');

            try {
                await client.query(sql);

                await client.query(
                    'INSERT INTO schema_migrations (version) VALUES ($1)',
                    [file]
                );

                await client.query('COMMIT');

                applied.add(file);

                logger.info(`Successfully applied: ${file}`);
            } catch (error) {
                await client.query('ROLLBACK');

                logger.error(`Failed on migration ${file}: ${error}`);
                throw error;
            }
        }
    } finally {
        if (lockAcquired) {
            try {
                await client.query(
                    'SELECT pg_advisory_unlock($1)',
                    [MIGRATION_LOCK_ID]
                );
            } catch {
                // Connection may already be unavailable.
            }
        }

        await client.end();
    }
}

async function main() {
    try {
        await runMigrations();
        logger.info('All carrier PostgreSQL migrations completed.');
    } catch (error) {
        logger.error('Carrier PostgreSQL migration failed:', error);
        process.exitCode = 1;
    }
}

main();
