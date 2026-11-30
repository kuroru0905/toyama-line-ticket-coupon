import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { errorResponse, ValidationError } from '@/lib/apiError';
import { requireLineUser } from '@/lib/lineAuth';

export const dynamic = 'force-dynamic';

// 若者の設定：「求人のお知らせを受け取らない」（LINEログインが必要）
export async function GET(req: Request) {
  try {
    const user = await requireLineUser(req);
    const { data, error } = await getSupabaseAdmin()
      .from('line_user_settings')
      .select('job_info_opt_out, job_info_opt_out_at')
      .eq('line_user_id', user.userId)
      .maybeSingle();
    if (error) throw error;
    return NextResponse.json({ jobInfoOptOut: data?.job_info_opt_out ?? false, optOutAt: data?.job_info_opt_out_at ?? null });
  } catch (err) {
    return errorResponse(err);
  }
}

// 切り替え。止めたら日時を記録し、受け取るに戻したら日時を消す
export async function PUT(req: Request) {
  try {
    const user = await requireLineUser(req);
    const body = (await req.json().catch(() => ({}))) as { jobInfoOptOut?: unknown };
    if (typeof body.jobInfoOptOut !== 'boolean') throw new ValidationError('設定の値が正しくありません');
    const now = new Date().toISOString();
    const db = getSupabaseAdmin();
    const { data: cur } = await db.from('line_user_settings').select('job_info_opt_out, job_info_opt_out_at').eq('line_user_id', user.userId).maybeSingle();
    // すでに止めているときに「止める」を押しても、止めた日時は最初のまま
    const optOutAt = body.jobInfoOptOut ? (cur?.job_info_opt_out ? cur.job_info_opt_out_at : now) : null;
    const { error } = await db
      .from('line_user_settings')
      .upsert({ line_user_id: user.userId, job_info_opt_out: body.jobInfoOptOut, job_info_opt_out_at: optOutAt, updated_at: now });
    if (error) throw error;
    return NextResponse.json({ jobInfoOptOut: body.jobInfoOptOut, optOutAt });
  } catch (err) {
    return errorResponse(err);
  }
}
