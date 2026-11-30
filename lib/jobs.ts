// 求人ページ（若者向け）の共通処理
// ・出すのは「公開中」で掲載終了日を過ぎていない求人だけ（下書き・審査中・差し戻し・掲載終了は出さない）
// ・公開中の求人に「変更の申請」があっても、承認されるまでは今の内容を出す（pending_changes は使わない）
// ・応募は若者から企業へ直接。ここでは応募者の情報を預からない
import type { SupabaseClient } from '@supabase/supabase-js';

export type JobCard = {
  id: string;
  imageUrl: string | null; // 求人の画像（横長16:9）。無ければ null
  company: string;
  title: string;
  location: string;
  employment_type: string;
};

export type JobDetail = JobCard & {
  genre: string;
  description: string;
  wage: string;
  working_hours: string;
  holidays: string;
  requirements: string;
  age_condition: 'none' | 'youth_regular_upper_limit';
  age_upper_limit: number | null;
  age_reason: string | null;
  apply_method: 'url' | 'email' | 'phone';
  apply_target: string;
  published_at: string | null;
  content_updated_at: string | null;
  expires_at: string | null;
};

// 求人の画像（スポンサーサイトと同じ形のものだけ表示する）
const IMAGE_PATH = /^jobs\/[0-9a-f-]{36}\/[0-9a-f]{16}\.(jpg|png|webp)$/;
function imageUrl(path: unknown): string | null {
  if (typeof path !== 'string' || !IMAGE_PATH.test(path)) return null;
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/sponsor-logos/${path}`;
}

const PUBLIC_COLS =
  'image_path, id, sponsor_id, genre_id, title, employment_type, description, location, wage, working_hours, holidays, requirements, age_condition, age_upper_limit, age_reason, apply_method, apply_target, published_at, content_updated_at, expires_at, status';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

// 公開中（掲載終了日を過ぎていない）
export function isOpen(p: { status: string; expires_at: string | null }): boolean {
  return p.status === 'published' && (!p.expires_at || new Date(p.expires_at).getTime() > Date.now());
}

async function companyNames(db: SupabaseClient, sponsorIds: string[]): Promise<Record<string, string>> {
  if (sponsorIds.length === 0) return {};
  const { data } = await db.from('sponsors').select('id, display_name').in('id', Array.from(new Set(sponsorIds)));
  return Object.fromEntries((data ?? []).map((s) => [s.id as string, s.display_name as string]));
}

// 求人ページ：ジャンルごとの公開中の求人（求人が0件のジャンルは出さない）
export async function listOpenJobs(db: SupabaseClient) {
  const nowIso = new Date().toISOString();
  const [genresRes, jobsRes] = await Promise.all([
    db.from('job_genres').select('id, name, sort_order').order('sort_order').order('name'),
    db
      .from('job_postings')
      .select('id, sponsor_id, genre_id, title, location, employment_type, published_at, image_path')
      .eq('status', 'published')
      .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
      .order('published_at', { ascending: false }),
  ]);
  if (genresRes.error) throw genresRes.error;
  if (jobsRes.error) throw jobsRes.error;
  const jobs = jobsRes.data ?? [];
  const names = await companyNames(db, jobs.map((j) => j.sponsor_id as string));
  const genres = (genresRes.data ?? [])
    .map((g) => ({
      id: g.id as string,
      name: g.name as string,
      jobs: jobs
        .filter((j) => j.genre_id === g.id)
        .map<JobCard>((j) => ({
          id: j.id as string,
          imageUrl: imageUrl(j.image_path),
          company: names[j.sponsor_id as string] ?? '',
          title: j.title as string,
          location: j.location as string,
          employment_type: j.employment_type as string,
        })),
    }))
    .filter((g) => g.jobs.length > 0);
  return genres;
}

// 求人の詳細。掲載を終えたものは closed: true（中身は返さない）
export async function getJob(db: SupabaseClient, id: string): Promise<{ closed: true } | { closed: false; job: JobDetail } | null> {
  if (!isUuid(id)) return null;
  const { data, error } = await db.from('job_postings').select(PUBLIC_COLS).eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  if (!isOpen(data as { status: string; expires_at: string | null })) {
    // 一度も公開されていない求人（下書き・審査中など）は、無いものとして扱う
    if (!data.published_at) return null;
    return { closed: true };
  }
  const [names, genre] = await Promise.all([
    companyNames(db, [data.sponsor_id as string]),
    db.from('job_genres').select('name').eq('id', data.genre_id).maybeSingle(),
  ]);
  return {
    closed: false,
    job: {
      id: data.id as string,
      imageUrl: imageUrl(data.image_path),
      company: names[data.sponsor_id as string] ?? '',
      genre: (genre.data?.name as string) ?? '',
      title: data.title as string,
      employment_type: data.employment_type as string,
      description: data.description as string,
      location: data.location as string,
      wage: data.wage as string,
      working_hours: data.working_hours as string,
      holidays: data.holidays as string,
      requirements: data.requirements as string,
      age_condition: data.age_condition as JobDetail['age_condition'],
      age_upper_limit: (data.age_upper_limit as number | null) ?? null,
      age_reason: (data.age_reason as string | null) ?? null,
      apply_method: data.apply_method as JobDetail['apply_method'],
      apply_target: data.apply_target as string,
      published_at: (data.published_at as string | null) ?? null,
      content_updated_at: (data.content_updated_at as string | null) ?? null,
      expires_at: (data.expires_at as string | null) ?? null,
    },
  };
}

// 特定募集情報等提供事業の届出番号（設定されていれば）
export async function noticeNo(db: SupabaseClient): Promise<string | null> {
  const { data } = await db.from('app_settings').select('value').eq('key', 'job_info_provider_notice_no').maybeSingle();
  const v = (data?.value as string | null) ?? null;
  return v && v.trim() ? v.trim() : null;
}
