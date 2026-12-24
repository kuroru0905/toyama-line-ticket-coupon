// データベースの構造と、手元で動く小さな Supabase は、toyama-sponsor-hub のものを使う（写しを2つ持たないため）
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export default async function setup() {
  const hub = path.resolve(__dirname, '../..', process.env.HUB_DIR ?? '../toyama-sponsor-hub');
  const file = path.join(hub, 'tests/support/local-supabase.ts');
  if (!existsSync(file)) throw new Error(`toyama-sponsor-hub を隣のフォルダに置くか、HUB_DIR で場所を教えてください（探した場所：${hub}）`);
  const { startLocalSupabase } = await import(/* @vite-ignore */ pathToFileURL(file).href);
  const local = await startLocalSupabase(path.resolve(__dirname, '../../.cache'));
  process.env.NEXT_PUBLIC_SUPABASE_URL = local.url;
  process.env.TEST_LOCAL_DATABASE_URL = local.databaseUrl;
  return local.stop;
}
