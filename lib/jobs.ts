// 求人ページ（若者向け）の共通処理
// ・出すのは「公開中」で掲載終了日を過ぎていない求人だけ（下書き・審査中・差し戻し・掲載終了は出さない）
// ・公開中の求人に「変更の申請」があっても、承認されるまでは今の内容を出す（pending_changes は使わない）
// ・応募は若者から企業へ直接。ここでは応募者の情報を預からない
// ・AIの要約と言葉の解説は、スポンサーサイトが公開時に作って保存したものを読むだけ（ここではAIを呼ばない）
//   元にした文章の指紋が今の内容と合うときだけ出す（内容が変わったのに古い要約が出るのを防ぐ）
import { createHash } from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

export type JobCard = {
  id: string;
  imageUrl: string | null; // 求人の画像（横長16:9）。無ければ null
  company: string;
  title: string;
  location: string;
  employment_type: string;
  summary: string | null; // AIの3行要約（改行区切り）。無ければ null
};

export type GlossaryItem = { term: string; explanation: string };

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
  glossary: GlossaryItem[]; // 原文の中の言葉の解説（要約が無いときは空）
};

// 求人の画像（スポンサーサイトと同じ形のものだけ表示する）
const IMAGE_PATH = /^jobs\/[0-9a-f-]{36}\/[0-9a-f]{16}\.(jpg|png|webp)$/;
function imageUrl(path: unknown): string | null {
  if (typeof path !== 'string' || !IMAGE_PATH.test(path)) return null;
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/sponsor-logos/${path}`;
}

const TEXT_COLS = 'title, employment_type, description, location, wage, working_hours, holidays, requirements';
const EASY_COLS = 'easy_summary, easy_glossary, easy_source_hash';
const PUBLIC_COLS = `image_path, id, sponsor_id, genre_id, ${TEXT_COLS}, age_condition, age_upper_limit, age_reason, apply_method, apply_target, published_at, content_updated_at, expires_at, status, ${EASY_COLS}`;

// スポンサーサイトの lib/easyJob.ts の easySourceHash と同じ作り方（項目の順番も同じにすること）
function easySourceHash(r: Record<string, unknown>): string {
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const fields = {
    title: str(r.title),
    employment_type: str(r.employment_type),
    description: str(r.description),
    location: str(r.location),
    wage: str(r.wage),
    working_hours: str(r.working_hours),
    holidays: str(r.holidays),
    requirements: str(r.requirements),
  };
  return createHash('sha256').update(JSON.stringify(fields)).digest('hex');
}

// 今の内容と合う要約だけ返す。形が崩れていたら出さない
function easyOf(r: Record<string, unknown>): { summary: string | null; glossary: GlossaryItem[] } {
  const summary = typeof r.easy_summary === 'string' ? r.easy_summary.trim() : '';
  if (!summary || typeof r.easy_source_hash !== 'string' || r.easy_source_hash !== easySourceHash(r)) return { summary: null, glossary: [] };
  const lines = summary.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 3);
  const original = [r.description, r.location, r.wage, r.working_hours, r.holidays, r.requirements].map((v) => (typeof v === 'string' ? v : '')).join('\n');
  const glossary = (Array.isArray(r.easy_glossary) ? r.easy_glossary : [])
    .map((g) => {
      const x = (g ?? {}) as { term?: unknown; explanation?: unknown };
      return { term: typeof x.term === 'string' ? x.term.trim() : '', explanation: typeof x.explanation === 'string' ? x.explanation.trim() : '' };
    })
    .filter((g) => g.term.length >= 2 && g.explanation && original.includes(g.term))
    .slice(0, 20);
  return { summary: lines.length ? lines.join('\n') : null, glossary };
}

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
      .select(`id, sponsor_id, genre_id, ${TEXT_COLS}, published_at, image_path, easy_summary, easy_source_hash`)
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
          summary: easyOf(j as Record<string, unknown>).summary,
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
  const easy = easyOf(data as Record<string, unknown>);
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
      summary: easy.summary,
      glossary: easy.glossary,
    },
  };
}

// 特定募集情報等提供事業の届出番号（設定されていれば）
export async function noticeNo(db: SupabaseClient): Promise<string | null> {
  const { data } = await db.from('app_settings').select('value').eq('key', 'job_info_provider_notice_no').maybeSingle();
  const v = (data?.value as string | null) ?? null;
  return v && v.trim() ? v.trim() : null;
}
