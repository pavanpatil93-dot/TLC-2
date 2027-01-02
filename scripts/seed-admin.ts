import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import { hashPassword, LOCAL_AUTH_SCHEMA_SQL } from '../server/localAuth.js';
import { UserRole } from '../src/types/tlc.js';

function loadDotEnvIfPresent(): void {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

async function main(): Promise<void> {
  loadDotEnvIfPresent();

  const databaseUrl = (process.env.DATABASE_URL || '').trim();
  if (!databaseUrl) {
    console.error('[seed-admin] ERROR: DATABASE_URL is not set.');
    process.exit(1);
  }

  const adminEmail = (process.env.ADMIN_EMAIL || 'pawan@theleasingcompany.in').trim().toLowerCase();
  const adminPassword = (process.env.ADMIN_PASSWORD || '').trim();
  const adminName = (process.env.ADMIN_NAME || 'Pawan Patil').trim();

  if (!adminPassword || adminPassword.length < 8) {
    console.error('[seed-admin] ERROR: ADMIN_PASSWORD must be set in .env (min 8 characters).');
    process.exit(1);
  }

  const pool = new Pool({ connectionString: databaseUrl });
  try {
    await pool.query(LOCAL_AUTH_SCHEMA_SQL);
    await pool.query(
      `ALTER TABLE public.tlc_local_users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ`
    );

    const passwordHash = hashPassword(adminPassword);
    const { rows } = await pool.query<{ id: string; email: string; role: string; status: string }>(
      `INSERT INTO public.tlc_local_users
         (email, password_hash, full_name, role, status, email_verified, updated_at)
       VALUES ($1, $2, $3, $4, 'Active', TRUE, NOW())
       ON CONFLICT (email) DO UPDATE SET
         password_hash = EXCLUDED.password_hash,
         full_name = EXCLUDED.full_name,
         role = EXCLUDED.role,
         status = 'Active',
         email_verified = TRUE,
         updated_at = NOW()
       RETURNING id::text, email, role, status`,
      [adminEmail, passwordHash, adminName, UserRole.SUPER_ADMIN]
    );

    const seeded = rows[0];
    console.log(
      `[seed-admin] Super Admin ready: id=${seeded.id} email=${seeded.email} role=${seeded.role} status=${seeded.status}`
    );
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('[seed-admin] FAILED:', err instanceof Error ? err.message : err);
  process.exit(1);
});
