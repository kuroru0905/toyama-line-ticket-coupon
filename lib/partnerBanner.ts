import { getSupabaseAdmin } from '@/lib/supabaseAdmin';

// 画面上部の横スクロールに出すパートナー（スポンサーサイトと同じ：企業・店舗枠の契約中・掲載OK＋管理者が足した掲示。ファン枠は出さない）
// 並び順：スポンサーサイトの管理画面で決めた順（banner_sort の小さい順）。順番が決まっていないもの（新しく入ったもの）は最後に、
// 企業 → 店舗 → 足した掲示、それぞれ登録順で付く
type BannerTier = 'corporate' | 'store' | 'extra';
// websiteUrl：ロゴを押したときに開くホームページ（無ければ押せない）
export type BannerPartner = { id: string; name: string; logoUrl: string | null; websiteUrl: string | null; tier: BannerTier };

const LOGO_BUCKET = 'sponsor-logos';

function logoPublicUrl(path: string | null): string | null {
  if (!path) return null;
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${LOGO_BUCKET}/${path}`;
}

// 念のため、http / https 以外は返さない（データベースにも同じ制約がある）
function safeUrl(v: unknown): string | null {
  return typeof v === 'string' && /^https?:\/\/\S+$/i.test(v) ? v : null;
}

const TIER_RANK: Record<BannerTier, number> = { corporate: 0, store: 1, extra: 2 };

type Sortable = BannerPartner & { sort: number | null; createdAt: string };

function compare(a: Sortable, b: Sortable): number {
  const sa = a.sort ?? Number.POSITIVE_INFINITY;
  const sb = b.sort ?? Number.POSITIVE_INFINITY;
  if (sa !== sb) return sa - sb;
  if (TIER_RANK[a.tier] !== TIER_RANK[b.tier]) return TIER_RANK[a.tier] - TIER_RANK[b.tier];
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export async function getBannerPartners(): Promise<BannerPartner[]> {
  const db = getSupabaseAdmin();
  const [sp, ex] = await Promise.all([
    db
      .from('sponsors')
      .select('id, tier, display_name, banner_name, logo_path, website_url, banner_sort, created_at')
      .eq('status', 'active')
      .eq('is_public', true)
      .in('tier', ['corporate', 'store']),
    db.from('partner_banner_extras').select('id, name, logo_path, website_url, banner_sort, created_at').eq('is_active', true),
  ]);
  if (sp.error) throw sp.error;
  if (ex.error) throw ex.error;
  const rows: Sortable[] = [
    ...(sp.data ?? []).map((s) => ({
      id: s.id as string,
      tier: s.tier as 'corporate' | 'store',
      name: ((s.banner_name as string | null) || (s.display_name as string)).slice(0, 40),
      logoUrl: logoPublicUrl(s.logo_path as string | null),
      websiteUrl: safeUrl(s.website_url),
      sort: (s.banner_sort as number | null) ?? null,
      createdAt: s.created_at as string,
    })),
    ...(ex.data ?? []).map((e) => ({
      id: e.id as string,
      tier: 'extra' as const,
      name: (e.name as string).slice(0, 40),
      logoUrl: logoPublicUrl(e.logo_path as string | null),
      websiteUrl: safeUrl(e.website_url),
      sort: (e.banner_sort as number | null) ?? null,
      createdAt: e.created_at as string,
    })),
  ];
  rows.sort(compare);
  return rows.map(({ id, name, logoUrl, websiteUrl, tier }) => ({ id, name, logoUrl, websiteUrl, tier }));
}
