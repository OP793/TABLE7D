// Keeps src/types/database.ts honest against the migrated schema until it is regenerated
// from the hosted project with `npm run gen:types`.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { createDb } from './helpers/db.ts';
import { Constants } from '../src/types/database.ts';

let db: PGlite;
const source = readFileSync('src/types/database.ts', 'utf8');

before(async () => {
  db = await createDb({ seed: false });
});

test('every table and column is typed, with the right nullability', async () => {
  const { rows } = await db.query<{ table_name: string; column_name: string; is_nullable: string }>(
    `select table_name, column_name, is_nullable from information_schema.columns
      where table_schema = 'public' order by table_name, column_name`,
  );
  const tables = [...new Set(rows.map((r) => r.table_name))];
  for (const table of tables) {
    const block = new RegExp(`\\n      ${table}: \\{\\s*Row: \\{([^}]*)\\}`).exec(source);
    assert.ok(block, `${table} has a Row type`);
    const typed = new Map([...block[1].matchAll(/(\w+): ([^;\n]+)/g)].map((m) => [m[1], m[2].includes('| null')]));
    const columns = rows.filter((r) => r.table_name === table);
    assert.deepEqual([...typed.keys()].sort(), columns.map((c) => c.column_name).sort(), `${table} columns`);
    for (const column of columns) {
      assert.equal(typed.get(column.column_name), column.is_nullable === 'YES', `${table}.${column.column_name} nullability`);
    }
  }
});

test('enum values match', async () => {
  const { rows } = await db.query<{ name: string; labels: string[] }>(
    `select t.typname as name, array_agg(e.enumlabel order by e.enumsortorder) as labels
       from pg_type t join pg_enum e on e.enumtypid = t.oid join pg_namespace n on n.oid = t.typnamespace
      where n.nspname = 'public' group by t.typname order by 1`,
  );
  assert.deepEqual(
    Object.fromEntries(rows.map((r) => [r.name, r.labels])),
    JSON.parse(JSON.stringify(Constants.public.Enums)),
  );
});

test('every public RPC is typed', async () => {
  const { rows } = await db.query<{ name: string }>(
    `select p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prorettype <> 'trigger'::regtype order by 1`,
  );
  const functions = /\n    Functions: \{([\s\S]*?)\n    Enums:/.exec(source)?.[1] ?? '';
  const typed = [...functions.matchAll(/\n      (\w+): \{/g)].map((m) => m[1]).sort();
  assert.deepEqual(typed, rows.map((r) => r.name));
});
