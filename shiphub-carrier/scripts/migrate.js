import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

import { config } from '../src/config/env.js';
import { logger } from '../src/shared/logger.js';

const { Client } = pg;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.join(__dirname, '../migrations');

function getDatabaseName(postgresUri) {
    const dbUrl = new URL(postgresUri);
    const database = dbUrl.pathname.replace(/^\//, '');

    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(database)) {
        throw new Error('PostgreSQL database name contains unsupported characters');
    }

    return database;
}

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

async function runMigrations() {
    const database = getDatabaseName(config.postgresUri);

    // 1. Ensure the configured database exists.
    await ensurePostgresDatabaseExists(database);

    // 2. Connect only after database creation.
    const client = new Client({
        connectionString: config.postgresUri,
        application_name: 'mockcarrier-migrate',
    });

    await client.connect();

    try {
        logger.info(`Connected to PostgreSQL database "${database}"`);

        await client.query('SELECT pg_advisory_lock(781234567)');

        await client.query(`
            CREATE TABLE IF NOT EXISTS schema_migrations (
                version VARCHAR(255) PRIMARY KEY,
                applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
        `);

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

            const filePath = path.join(MIGRATIONS_DIR, file);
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

                logger.info(`Successfully applied: ${file}`);
            } catch (error) {
                await client.query('ROLLBACK');

                logger.error(`Failed on migration ${file}:`, error);
                throw error;
            }
        }
    } finally {
        try {
            await client.query('SELECT pg_advisory_unlock(781234567)');
        } catch {
            // Connection may already be unavailable.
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
