import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import pg from 'pg';
import { createApp } from '../server/app.js';
import { migrate } from '../server/migrate.js';
import { hashPassword } from '../server/security.js';
import type { AiVideoState, VideoAI } from '../server/gemini-video.js';
import type { StoredVideo, VideoStorage } from '../server/video-provider.js';

const url = process.env.TEST_DATABASE_URL;
if (!url || new URL(url).pathname !== '/lumina_test') throw new Error('Media tests require the isolated lumina_test database');
const schema = `media_${randomBytes(6).toString('hex')}`;
const root = new pg.Pool({ connectionString: url, connectionTimeoutMillis: 5000 });
const pool = new pg.Pool({ connectionString: url, options: `-c search_path=${schema}`, connectionTimeoutMillis: 5000 });
const files = new Map<string, StoredVideo>();
const storage: VideoStorage = {
  token: vi.fn(async () => 'scoped-client-test-token'),
  head: vi.fn(async pathname => { const file = files.get(pathname); if (!file) throw new Error('Missing'); return file; }),
  remove: vi.fn(async () => {}),
};
const markdown = '## Кратко\n\nИнкапсуляция скрывает состояние объекта.\n\n## Разбор лекции\n\nВ записи показан класс Account с приватным полем balance.';
const transcript = 'Начнём с класса Account. Его поле balance хранит остаток на счёте.';
const advance = vi.fn(async (state: AiVideoState) => {
  if (state.status === 'uploading') return { status: 'processing' as const, uploadOffset: state.source_size ?? 0, fileName: 'files/testlecture', fileUri: 'https://generativelanguage.googleapis.com/v1beta/files/testlecture' };
  if (state.status === 'processing') return { status: 'generating' as const };
  return { status: 'ready' as const, markdown, transcript, chapters: [{ seconds: 0, title: 'Инкапсуляция' }, { seconds: 30, title: 'Пример Account' }] };
});
const ai: VideoAI = { advance, removeFile: vi.fn(async () => {}) };
const config = { uploadEnabled: true, aiEnabled: true, maxVideoBytes: 500 * 1024 * 1024, maxVideoMinutes: 120 };
const app = createApp(pool, { cookieSecure: false, serveStatic: false, rateLimit: false, media: { storage, ai, capabilities: () => config } });
type Agent = ReturnType<typeof request.agent>;
const teacher = request.agent(app), otherTeacher = request.agent(app), student = request.agent(app), device = request.agent(app), owner = request.agent(app);
const password = `A!${randomBytes(20).toString('hex')}`;
let lessonId = '', assetId = '', summaryId = '', reservation: { id: string; pathname: string };
async function mutate(client: Agent, method: 'post' | 'patch' | 'delete', path: string, body?: unknown) {
  const csrf = (await client.get('/api/auth/csrf').expect(200)).body.csrfToken;
  return client[method](path).set('X-CSRF-Token', csrf).send(body);
}
async function login(client: Agent, name: string) { await mutate(client, 'post', '/api/auth/login', { email: `${name}@media.test`, password }); }
const uploadInput = { courseId: 'course', name: 'oop-lecture.mp4', contentType: 'video/mp4', size: 1000, durationSeconds: 65 };

describe('Video uploads and shared AI lecture summaries with actual PostgreSQL', () => {
  beforeAll(async () => {
    expect((await root.query('SELECT current_database() AS name')).rows[0].name).toBe('lumina_test');
    await root.query(`CREATE SCHEMA ${schema}`); await migrate(pool);
    const hash = await hashPassword(password);
    for (const [id, role] of [['owner', 'superadmin'], ['teacher', 'teacher'], ['other', 'teacher'], ['student', 'student']]) await pool.query('INSERT INTO users(id,name,email,password_hash,role) VALUES($1,$1,$2,$3,$4)', [id, `${id}@media.test`, hash, role]);
    await pool.query("INSERT INTO courses(id,title,description,category,author_id,status) VALUES('course','OOP','Объектно-ориентированное программирование','IT','teacher','published'),('other-course','Другой курс','Материалы другого автора','IT','other','published'); INSERT INTO modules(id,course_id,title,position) VALUES('module','course','Основы',0),('other-module','other-course','Основы',0); INSERT INTO enrollments(user_id,course_id) VALUES('student','course')");
    await Promise.all([login(teacher, 'teacher'), login(otherTeacher, 'other'), login(student, 'student'), login(device, 'student'), login(owner, 'owner')]);
  });
  afterAll(async () => { await pool.end(); await root.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await root.end(); });

  it('requires authentication, CSRF, ownership and valid file metadata before issuing a scoped upload token', async () => {
    await request(app).get('/api/media/capabilities').expect(401);
    expect((await student.get('/api/media/capabilities')).status).toBe(403);
    expect((await mutate(student, 'post', '/api/media/uploads', uploadInput)).status).toBe(403);
    expect((await mutate(otherTeacher, 'post', '/api/media/uploads', uploadInput)).status).toBe(403);
    await teacher.post('/api/media/uploads').send(uploadInput).expect(403);
    expect((await mutate(teacher, 'post', '/api/media/uploads', { ...uploadInput, size: 600 * 1024 * 1024 })).status).toBe(400);
    expect((await mutate(teacher, 'post', '/api/media/uploads', { ...uploadInput, contentType: 'text/html' })).status).toBe(400);
    expect((await mutate(teacher, 'post', '/api/media/uploads', { ...uploadInput, durationSeconds: 8000 })).status).toBe(400);
    const created = await mutate(teacher, 'post', '/api/media/uploads', uploadInput);
    expect(created.status).toBe(201); expect(created.body.clientToken).toBe('scoped-client-test-token');
    reservation = created.body; assetId = reservation.id;
    expect(reservation.pathname).toMatch(/^lectures\/course\/[\w-]+\.mp4$/);
    expect(storage.token).toHaveBeenCalledWith(reservation.pathname, 'video/mp4', 1000);
  });
  it('verifies stored file metadata rather than trusting a client URL, and binds it to its own course', async () => {
    expect((await mutate(teacher, 'post', `/api/media/${assetId}/finalize`)).status).toBe(409);
    const url = `https://test-store.public.blob.vercel-storage.com/${reservation.pathname}`;
    files.set(reservation.pathname, { url, pathname: reservation.pathname, size: 999, contentType: 'video/mp4' });
    expect((await mutate(teacher, 'post', `/api/media/${assetId}/finalize`)).status).toBe(400);
    files.get(reservation.pathname)!.size = 1000;
    const finished = await mutate(teacher, 'post', `/api/media/${assetId}/finalize`, { url: 'https://evil.test/pretend.mp4' });
    expect(finished.status).toBe(200); expect(finished.body.asset.url).toBe(url); expect(finished.body.asset.durationSeconds).toBe(65);
    const foreign = await mutate(otherTeacher, 'post', '/api/courses/other-course/modules/other-module/lessons', { title: 'Чужая запись', type: 'video', duration: 1, videoAssetId: assetId });
    expect(foreign.status).toBe(400);
    const added = await mutate(teacher, 'post', '/api/courses/course/modules/module/lessons', { title: 'Инкапсуляция: видеолекция', type: 'video', duration: 10, videoAssetId: assetId });
    expect(added.status).toBe(201); lessonId = added.body.lessonId;
    expect(added.body.course.modules[0].lessons[0]).toMatchObject({ id: lessonId, videoAssetId: assetId, duration: 2, videoUrl: url });
    expect((await mutate(teacher, 'delete', `/api/media/${assetId}`)).status).toBe(409);
    expect((await mutate(otherTeacher, 'post', `/api/media/${assetId}/finalize`)).status).toBe(403);
  });
  it('creates one resumable analysis job and hides its provider secrets and draft from students', async () => {
    expect((await mutate(student, 'post', `/api/lessons/${lessonId}/summary/start`, { language: 'ru' })).status).toBe(403);
    expect((await mutate(otherTeacher, 'post', `/api/lessons/${lessonId}/summary/start`, { language: 'ru' })).status).toBe(403);
    const queued = await teacher.get(`/api/lessons/${lessonId}/summary`).expect(200);
    expect(queued.body.summary.status).toBe('uploading');
    const started = await mutate(teacher, 'post', `/api/lessons/${lessonId}/summary/start`, { language: 'ru' });
    expect(started.status).toBe(200); summaryId = started.body.summary.id; expect(summaryId).toBe(queued.body.summary.id);
    const again = await mutate(teacher, 'post', `/api/lessons/${lessonId}/summary/start`, { language: 'kk' });
    expect(again.body.summary.id).toBe(summaryId);
    const step = await mutate(teacher, 'post', `/api/lessons/${lessonId}/summary/step`, { id: summaryId });
    expect(step.body.summary.status).toBe('processing'); expect(JSON.stringify(step.body)).not.toContain('file_uri'); expect(JSON.stringify(step.body)).not.toContain('files/testlecture');
    expect((await student.get(`/api/lessons/${lessonId}/summary`).expect(200)).body.summary).toBeNull();
    await owner.get(`/api/lessons/${lessonId}/summary`).expect(403);
    const resumed = await teacher.get(`/api/lessons/${lessonId}/summary`).expect(200); expect(resumed.body.summary.id).toBe(summaryId);
    expect((await mutate(teacher, 'post', `/api/lessons/${lessonId}/summary/step`, { id: summaryId })).body.summary.status).toBe('generating');
    expect((await mutate(teacher, 'post', `/api/lessons/${lessonId}/summary/step`, { id: summaryId })).body.summary).toMatchObject({ status: 'ready', markdown, transcript, published: false });
    expect(ai.removeFile).toHaveBeenCalledWith('files/testlecture');
    expect((await student.get(`/api/lessons/${lessonId}/summary`).expect(200)).body.summary).toBeNull();
  });
  it('publishes reviewed edits and shares them across two devices without changing personal notes', async () => {
    const text = `${markdown}\n\n## Проверка\n\nПроверено преподавателем.`;
    expect((await mutate(student, 'patch', `/api/lessons/${lessonId}/summary`, { id: summaryId, markdown: text, chapters: [], published: true })).status).toBe(403);
    expect((await mutate(teacher, 'patch', `/api/lessons/${lessonId}/summary`, { id: summaryId, markdown: text, chapters: [{ seconds: 121, title: 'За пределами урока' }], published: true })).status).toBe(400);
    const saved = await mutate(teacher, 'patch', `/api/lessons/${lessonId}/summary`, { id: summaryId, markdown: text, transcript: 'Исправленная расшифровка.', chapters: [{ seconds: 30, title: 'Пример класса' }], published: true });
    expect(saved.status).toBe(200);
    for (const client of [student, device]) expect((await client.get(`/api/lessons/${lessonId}/summary`).expect(200)).body.summary).toMatchObject({ markdown: text, transcript: 'Исправленная расшифровка.', published: true });
    expect((await pool.query('SELECT count(*)::int AS n FROM notes')).rows[0].n).toBe(0);
    expect((await mutate(teacher, 'patch', `/api/lessons/${lessonId}/summary`, { id: summaryId, markdown: text, chapters: [], published: false })).status).toBe(200);
    expect((await device.get(`/api/lessons/${lessonId}/summary`).expect(200)).body.summary).toBeNull();
  });
  it('does not duplicate paid generation during overlapping requests or after a terminated worker lease', async () => {
    await pool.query("UPDATE video_summaries SET status='generating',lease_token='other-worker',lease_until=now()+interval '1 minute' WHERE id=$1", [summaryId]);
    const before = advance.mock.calls.length;
    expect((await mutate(teacher, 'post', `/api/lessons/${lessonId}/summary/step`, { id: summaryId })).body.summary.status).toBe('generating');
    expect(advance.mock.calls).toHaveLength(before);
    await pool.query("UPDATE video_summaries SET lease_until=now()-interval '1 minute' WHERE id=$1", [summaryId]);
    expect((await mutate(teacher, 'post', `/api/lessons/${lessonId}/summary/step`, { id: summaryId })).body.summary.status).toBe('failed');
    expect(advance.mock.calls).toHaveLength(before);
  });
  it('keeps raw provider errors private and allows a controlled restart', async () => {
    const restarted = await mutate(teacher, 'post', `/api/lessons/${lessonId}/summary/start`, { language: 'kk' });
    const id = restarted.body.summary.id; expect(id).not.toBe(summaryId); expect(restarted.body.summary.language).toBe('kk');
    advance.mockRejectedValueOnce(new Error('secret-provider-key-and-upload-url'));
    const failed = await mutate(teacher, 'post', `/api/lessons/${lessonId}/summary/step`, { id });
    expect(failed.body.summary.status).toBe('failed'); expect(JSON.stringify(failed.body)).not.toContain('secret-provider');
    expect((await mutate(teacher, 'post', `/api/lessons/${lessonId}/summary/step`, { id: summaryId })).status).toBe(409);
  });
  it('reports disconnected services clearly and rejects arbitrary external URLs for AI analysis', async () => {
    config.uploadEnabled = false;
    expect((await mutate(teacher, 'post', '/api/media/uploads', uploadInput)).status).toBe(503); config.uploadEnabled = true;
    config.aiEnabled = false;
    expect((await mutate(teacher, 'post', `/api/lessons/${lessonId}/summary/start`, { language: 'ru' })).status).toBe(503); config.aiEnabled = true;
    const result = await mutate(teacher, 'post', '/api/courses/course/modules/module/lessons', { title: 'Внешняя запись', type: 'video', videoUrl: 'https://example.com/lecture.mp4', duration: 10 });
    expect(result.status).toBe(201); expect(result.body.analysisNotice).toContain('YouTube');
    expect((await mutate(teacher, 'post', `/api/lessons/${result.body.lessonId}/summary/start`, { language: 'ru' })).status).toBe(400);
    const anon = request.agent(app); await anon.get(`/api/lessons/${lessonId}/summary`).expect(401);
  });
});
