import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { errorResponse, ValidationError } from '@/lib/apiError';
import { requireLineUser } from '@/lib/lineAuth';

export const dynamic = 'force-dynamic';

// 若者の設定（LINEログインが必要）
// ・「求人のお知らせを受け取らない」
// ・求人の詳細の読み方（explain：AI解説モード／plain：解説なしモード）
type ViewMode = 'explain' | 'plain';
const isViewMode = (v: unknown): v is ViewMode => v === 'explain' || v === 'plain';

export async function GET(req: Request) {
  try {
    const user = await requireLineUser(req);
    const { data, error } = await getSupabaseAdmin()
      .from('line_user_settings')
      .select('job_info_opt_out, job_info_opt_out_at, job_view_mode')
      .eq('line_user_id', user.userId)
      .maybeSingle();
    if (error) throw error;
    return NextResponse.json({
      jobInfoOptOut: data?.job_info_opt_out ?? false,
      optOutAt: data?.job_info_opt_out_at ?? null,
      jobViewMode: isViewMode(data?.job_view_mode) ? data.job_view_mode : 'explain',
    });
  } catch (err) {
    return errorResponse(err);
  }
}

// 切り替え。送られてきた項目だけ変え、もう一方は今の値のまま残す
// お知らせを止めたら日時を記録し、受け取るに戻したら日時を消す
export async function PUT(req: Request) {
  try {
    const user = await requireLineUser(req);
    const body = (await req.json().catch(() => ({}))) as { jobInfoOptOut?: unknown; jobViewMode?: unknown };
    const hasOptOut = body.jobInfoOptOut !== undefined;
    const hasView = body.jobViewMode !== undefined;
    if (!hasOptOut && !hasView) throw new ValidationError('設定の値が正しくありません');
    if (hasOptOut && typeof body.jobInfoOptOut !== 'boolean') throw new ValidationError('設定の値が正しくありません');
    if (hasView && !isViewMode(body.jobViewMode)) throw new ValidationError('設定の値が正しくありません');

    const now = new Date().toISOString();
    const db = getSupabaseAdmin();
    const { data: cur, error: curErr } = await db
      .from('line_user_settings')
      .select('job_info_opt_out, job_info_opt_out_at, job_view_mode')
      .eq('line_user_id', user.userId)
      .maybeSingle();
    if (curErr) throw curErr;

    const optOut = hasOptOut ? (body.jobInfoOptOut as boolean) : (cur?.job_info_opt_out ?? false);
    // すでに止めているときに「止める」を押しても、止めた日時は最初のまま
    const optOutAt = optOut ? (cur?.job_info_opt_out ? cur.job_info_opt_out_at : now) : null;
    const viewMode: ViewMode = hasView ? (body.jobViewMode as ViewMode) : isViewMode(cur?.job_view_mode) ? cur.job_view_mode : 'explain';

    const { error } = await db
      .from('line_user_settings')
      .upsert({ line_user_id: user.userId, job_info_opt_out: optOut, job_info_opt_out_at: optOutAt, job_view_mode: viewMode, updated_at: now });
    if (error) throw error;
    return NextResponse.json({ jobInfoOptOut: optOut, optOutAt, jobViewMode: viewMode });
  } catch (err) {
    return errorResponse(err);
  }
}
