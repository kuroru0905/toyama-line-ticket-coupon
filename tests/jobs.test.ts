// 求人ページ：公開中の求人だけを、今の内容のまま出す
import { describe, expect, it } from 'vitest';
import { GET as list } from '@/app/api/jobs/route';
import { GET as detail } from '@/app/api/jobs/[id]/route';
import { addJob, hoursFromNow, params, request } from './support/helpers';

const titles = async () => ((await (await list()).json()).genres as { jobs: { title: string }[] }[]).flatMap((g) => g.jobs.map((j) => j.title));
const open = (id: string) => detail(request(`/api/jobs/${id}`, { method: 'GET' }), params(id));

describe('求人ページ', () => {
  it('公開中の求人だけが一覧に出る', async () => {
    await addJob({ title: '公開中' });
    await addJob({ title: '期限切れ', expires_at: hoursFromNow(-1) });
    for (const status of ['draft', 'pending', 'rejected', 'closed']) await addJob({ title: status, status });
    expect(await titles()).toEqual(['公開中']);
  });

  it('一度も公開していない求人は見つからず、掲載を終えた求人は中身を返さない', async () => {
    expect((await open((await addJob({ status: 'pending', published_at: null })).id)).status).toBe(404);
    const closed = await open((await addJob({ status: 'closed' })).id);
    expect(closed.status).toBe(200);
    const body = await closed.json();
    expect(body.closed).toBe(true);
    expect(body.job).toBeUndefined();
  });

  it('承認前の変更と、元の文章に合わない古い要約は出さない', async () => {
    const job = await addJob({ pending_changes: { wage: '月給25万円' }, revision_status: 'pending', easy_summary: '古い要約', easy_source_hash: '0'.repeat(64) });
    const body = await (await open(job.id)).json();
    expect(body.job).toMatchObject({ wage: '月給20万円', summary: null });
    expect(JSON.stringify(body)).not.toContain('25万円');
  });
});
