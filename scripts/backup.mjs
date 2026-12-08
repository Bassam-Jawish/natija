// Backups for a lab server, with no extra programs (the embedded PostgreSQL has no pg_dump).
//
//   node scripts/backup.mjs                 back up now into .data/backups (keeps the last 30)
//   node scripts/backup.mjs --to D:\Backup  also copy the file there (a second disk or USB stick)
//   node scripts/backup.mjs --restore FILE  put a backup back (stop the lab server first!)
//
// A backup is one gzip file of JSON: every table's rows, read as the database owner. A restore
// recreates the tables with the migrations and loads the rows back exactly (the audit log's hash
// chain stays valid), then moves the counters past the restored values.
import { copyFileSync, createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createGunzip, createGzip } from 'node:zlib';
import { once } from 'node:events';
import pg from 'pg';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const BACKUP_DIR = join(root, '.data', 'backups');
const OWNER_URL = process.env.DATABASE_URL ?? `postgres://postgres:postgres@localhost:${process.env.PG_PORT ?? 5433}/natija`;
const KEEP = Number(process.env.BACKUP_KEEP ?? 30);
const BATCH = 2000;

async function tables(client) {
  const r = await client.query(`select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name`);
  return r.rows.map((x) => x.table_name);
}

/**
 * The select list that loads a table's rows from a backup: a column that can't be null but has a
 * default takes the default when the backup has no value for it (a backup made before the column
 * existed, e.g. orders.track_code). Every other column loads exactly as saved.
 */
async function loadColumns(client, name) {
  const r = await client.query(
    `select column_name, column_default, is_nullable from information_schema.columns where table_schema = 'public' and table_name = $1 order by ordinal_position`,
    [name],
  );
  return r.rows
    .map((c) => (c.is_nullable === 'NO' && c.column_default !== null ? `coalesce(r."${c.column_name}", ${c.column_default})` : `r."${c.column_name}"`))
    .join(', ');
}

function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** Write one backup file; returns its path. */
export async function backup({ copyTo } = {}) {
  mkdirSync(BACKUP_DIR, { recursive: true });
  const file = join(BACKUP_DIR, `natija-${stamp()}.json.gz`);
  const client = new pg.Client({ connectionString: OWNER_URL });
  await client.connect();
  const gz = createGzip();
  const out = createWriteStream(file);
  gz.pipe(out);
  const write = async (text) => {
    if (!gz.write(text)) await once(gz, 'drain');
  };
  let rows = 0;
  try {
    // One snapshot for every table, so the backup is consistent.
    await client.query('begin isolation level repeatable read read only');
    const names = await tables(client);
    await write(`{"format":"natija-backup","version":1,"createdAt":${JSON.stringify(new Date().toISOString())},"tables":{`);
    for (const [i, name] of names.entries()) {
      await write(`${i ? ',' : ''}${JSON.stringify(name)}:[`);
      let first = true;
      for (let offset = 0; ; offset += BATCH) {
        const r = await client.query(`select row_to_json(t) as j from (select * from "${name}" order by ctid limit ${BATCH} offset ${offset}) t`);
        for (const row of r.rows) {
          await write(`${first ? '' : ','}${JSON.stringify(row.j)}`);
          first = false;
          rows++;
        }
        if (r.rows.length < BATCH) break;
      }
      await write(']');
    }
    await write('}}');
    await client.query('commit');
  } finally {
    await client.end();
    gz.end();
    await once(out, 'finish');
  }
  // Keep the newest KEEP backups.
  const old = readdirSync(BACKUP_DIR)
    .filter((f) => /^natija-\d{8}-\d{6}\.json\.gz$/.test(f))
    .sort()
    .reverse()
    .slice(KEEP);
  for (const f of old) unlinkSync(join(BACKUP_DIR, f));
  if (copyTo) {
    mkdirSync(copyTo, { recursive: true });
    copyFileSync(file, join(copyTo, basename(file)));
  }
  return { file, rows, bytes: statSync(file).size };
}

/** The newest backup's time, or null. */
export function lastBackupAt() {
  if (!existsSync(BACKUP_DIR)) return null;
  const files = readdirSync(BACKUP_DIR).filter((f) => /^natija-\d{8}-\d{6}\.json\.gz$/.test(f)).sort();
  return files.length ? statSync(join(BACKUP_DIR, files.at(-1))).mtime : null;
}

async function readJson(file) {
  const chunks = [];
  const stream = createReadStream(file).pipe(createGunzip());
  for await (const c of stream) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

/** Replace the database content with a backup. The lab server must be stopped. */
export async function restore(file) {
  const data = await readJson(file);
  if (data.format !== 'natija-backup') throw new Error('Not a Natija backup file.');
  const client = new pg.Client({ connectionString: OWNER_URL });
  await client.connect();
  try {
    const names = (await tables(client)).filter((n) => n !== '__drizzle_migrations');
    await client.query('begin');
    // As the owner (superuser) with triggers and foreign-key checks off for the load.
    await client.query(`set local session_replication_role = replica`);
    await client.query(`truncate ${names.map((n) => `"${n}"`).join(', ')} restart identity cascade`);
    for (const name of names) {
      const list = data.tables[name] ?? [];
      const columns = list.length ? await loadColumns(client, name) : '';
      for (let i = 0; i < list.length; i += 500) {
        await client.query(`insert into "${name}" select ${columns} from json_populate_recordset(null::"${name}", $1::json) r`, [JSON.stringify(list.slice(i, i + 500))]);
      }
    }
    // Serial counters continue after the restored rows.
    const seqs = await client.query(
      `select c.table_name, c.column_name from information_schema.columns c where c.table_schema = 'public' and c.column_default like 'nextval(%'`,
    );
    for (const s of seqs.rows) {
      await client.query(
        `select setval(pg_get_serial_sequence('"${s.table_name}"', '${s.column_name}'), coalesce((select max("${s.column_name}") from "${s.table_name}"), 0) + 1, false)`,
      );
    }
    await client.query('commit');
    return { tables: names.length, rows: names.reduce((n, t) => n + (data.tables[t]?.length ?? 0), 0), createdAt: data.createdAt };
  } catch (err) {
    await client.query('rollback').catch(() => {});
    throw err;
  } finally {
    await client.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = process.argv.slice(2);
  const flag = (name) => {
    const i = args.indexOf(name);
    return i >= 0 ? (args[i + 1] ?? true) : null;
  };
  const restoreFile = flag('--restore');
  const job = restoreFile ? restore(String(restoreFile)) : backup({ copyTo: flag('--to') || process.env.BACKUP_COPY_DIR || undefined });
  job
    .then((r) => console.log(restoreFile ? `Restored ${r.rows} rows in ${r.tables} tables (backup of ${r.createdAt}).` : `Backup written: ${r.file} (${r.rows} rows, ${Math.round(r.bytes / 1024)} KB).`))
    .catch((err) => {
      console.error(err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
