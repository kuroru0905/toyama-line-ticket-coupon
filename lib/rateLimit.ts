import type { SupabaseClient } from '@supabase/supabase-js';

// 回数の上限。windowSeconds 秒の間に max 回まで true を返す（DBの中で順番に数えるので、同時に送られても超えない）
// key に個人情報は入れない（IPやLINEのIDは、元に戻せない指紋にしてから渡す）
export async function hitRateLimit(db: SupabaseClient, key: string, max: number, windowSeconds: number): Promise<boolean> {
  const { data, error } = await db.rpc('machikippu_hit_rate_limit', { p_key: key, p_max: max, p_window_seconds: windowSeconds });
  if (error) throw error;
  return data === true;
}
