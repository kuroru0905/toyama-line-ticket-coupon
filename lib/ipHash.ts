import { createHmac } from 'crypto';

// 送信元（IPアドレス）は、そのままでは保存しない。元に戻せない形（HMAC）にして、回数の制限にだけ使う
// purpose ごとに別の値になる（「内容が違う」の知らせと、求人の行動記録で突き合わせられないように）
export function ipHash(req: Request, purpose: string): string | null {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('x-real-ip') || '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';
  if (!ip || !key) return null;
  return createHmac('sha256', key).update(`${purpose}:${ip}`).digest('hex').slice(0, 32);
}
