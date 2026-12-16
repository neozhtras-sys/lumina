import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { z } from 'zod';
import { transaction, type Database } from './db.js';
import { audit, HttpError, learningAccess, ownCourse, type Identity } from './repository.js';
import { MAX_VIDEO_BYTES, MAX_VIDEO_MINUTES, VIDEO_TYPES, mediaCapabilities, safeBlobUrl, youtubeUrl } from './media-config.js';
import { blobStorage, type VideoStorage } from './video-provider.js';
import { geminiVideo, type VideoAI } from './gemini-video.js';
import type { VideoAsset, VideoSummary } from '../src/types/media.js';

type Actor = Exclude<Identity, null>;
type Row = Record<string, any>;
export interface MediaDependencies { storage?: VideoStorage; ai?: VideoAI; capabilities?: typeof mediaCapabilities }
export const reserveSchema = z.object({ courseId: z.string().min(1).max(100), name: z.string().trim().min(1).max(200),
  contentType: z.enum(['video/mp4', 'video/webm', 'video/quicktime']), size: z.number().int().min(1).max(MAX_VIDEO_BYTES), durationSeconds: z.number().positive().max(MAX_VIDEO_MINUTES * 60) }).strict();
export const summaryPatchSchema = z.object({ id: z.string().uuid(), markdown: z.string().trim().min(40).max(40000),
  transcript: z.string().max(240000).optional(), published: z.boolean(), chapters: z.array(z.object({ seconds: z.number().int().min(0).max(MAX_VIDEO_MINUTES * 60), title: z.string().trim().min(1).max(180) })).max(32) }).strict();
export const summaryStartSchema = z.object({ language: z.enum(['ru', 'kk']).default('ru'), regenerate: z.boolean().default(false) }).strict();

const assetView = (row: Row): VideoAsset => ({ id: row.id, name: row.name, size: Number(row.size), contentType: row.content_type, durationSeconds: row.duration_seconds, url: row.url });
const summaryView = (row: Row): VideoSummary => ({ id: row.id, lessonId: row.lesson_id, status: row.status, language: row.language,
  progress: row.status === 'ready' ? 100 : row.status === 'generating' ? 85 : row.status === 'processing' ? 70 : row.status === 'uploading' ? Math.round(5 + 60 * Number(row.upload_offset) / (Number(row.source_size) || 1)) : 0,
  markdown: row.markdown, transcript: row.transcript, chapters: row.chapters, error: row.error, published: row.published, model: row.model, updatedAt: row.updated_at.toISOString() });

async function manager(db: Database, who: Actor, courseId: string) {
  const current = (await db.query('SELECT id,role FROM users WHERE id=$1 AND disabled=false', [who.id])).rows[0];
  if (!current || current.role !== 'teacher') throw new HttpError(403, 'Материалами управляет преподаватель дисциплины');
  await ownCourse(db, current, courseId);
}
async function managedLesson(db: Database, who: Actor, lessonId: string) {
  const lesson = (await db.query(`SELECT l.*, m.course_id, a.url AS asset_url, a.size AS asset_size, a.content_type AS asset_type
    FROM lessons l JOIN modules m ON m.id=l.module_id LEFT JOIN video_assets a ON a.id=l.video_asset_id AND a.status='ready' WHERE l.id=$1`, [lessonId])).rows[0];
  if (!lesson) throw new HttpError(404, 'Урок не найден');
  await manager(db, who, lesson.course_id);
  if (lesson.type !== 'video') throw new HttpError(400, 'Анализ доступен только для видеолекций');
  return lesson;
}
export function createMediaService(pool: Pool, dependencies: MediaDependencies = {}) {
  const storage = dependencies.storage ?? blobStorage, ai = dependencies.ai ?? geminiVideo;
  const capabilities = dependencies.capabilities ?? mediaCapabilities;
  async function startSummary(db: Database, who: Actor, lessonId: string, input: z.infer<typeof summaryStartSchema>) {
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,3))', [who.id]);
    await db.query('SELECT id FROM lessons WHERE id=$1 FOR UPDATE', [lessonId]);
    const lesson = await managedLesson(db, who, lessonId);
    if (!capabilities().aiEnabled) throw new HttpError(503, 'ИИ не подключён. Добавьте GEMINI_API_KEY в настройках сервера.');
    if (lesson.duration > MAX_VIDEO_MINUTES) throw new HttpError(400, `Разделите запись на части до ${MAX_VIDEO_MINUTES} минут.`);
    const previous = (await db.query('SELECT * FROM video_summaries WHERE lesson_id=$1', [lessonId])).rows[0];
    if (previous && previous.status !== 'failed' && (previous.status !== 'ready' || !input.regenerate)) return summaryView(previous);
    const url = lesson.asset_url ? safeBlobUrl(lesson.asset_url) : youtubeUrl(lesson.video_url ?? '');
    if (!url) throw new HttpError(400, 'Для анализа загрузите сам видеофайл или укажите публичное YouTube-видео. Произвольные ссылки на файлы не анализируются.');
    const recent = (await db.query("SELECT count(*)::int AS count FROM audit_events WHERE actor_id=$1 AND action='summary.request' AND created_at>now()-interval '1 day'", [who.id])).rows[0].count;
    if (recent >= 5) throw new HttpError(429, 'Доступно до 5 запусков анализа в сутки на аккаунт.');
    const model = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
    if (!/^gemini-[a-zA-Z0-9.\-]+$/.test(model)) throw new HttpError(503, 'Проверьте GEMINI_MODEL в настройках сервера.');
    const row = (await db.query(`INSERT INTO video_summaries(id,lesson_id,requested_by,status,language,model,source_url,source_size,source_type,source_duration)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(lesson_id) DO UPDATE SET id=excluded.id,requested_by=excluded.requested_by,status=excluded.status,
      language=excluded.language,model=excluded.model,source_url=excluded.source_url,source_size=excluded.source_size,source_type=excluded.source_type,source_duration=excluded.source_duration,
      upload_url=null,upload_offset=0,file_name=null,file_uri=null,markdown='',transcript='',chapters='[]',error=null,published=false,lease_token=null,lease_until=null,created_at=now(),updated_at=now() RETURNING *`,
      [randomUUID(), lessonId, who.id, lesson.asset_url ? 'uploading' : 'generating', input.language, model, url, lesson.asset_size ?? null, lesson.asset_type ?? null, lesson.duration])).rows[0];
    await audit(db, who.id, 'summary.request', lessonId); return summaryView(row);
  }
  return {
    capabilities,
    async list(who: Actor, courseId: string) {
      await manager(pool, who, courseId);
      return (await pool.query("SELECT * FROM video_assets WHERE course_id=$1 AND status='ready' ORDER BY created_at DESC LIMIT 100", [courseId])).rows.map(assetView);
    },
    async reserve(who: Actor, input: z.infer<typeof reserveSchema>) {
      await manager(pool, who, input.courseId);
      if (!capabilities().uploadEnabled) throw new HttpError(503, 'Видеохранилище не подключено. Добавьте BLOB_READ_WRITE_TOKEN в настройках сервера.');
      const id = randomUUID(), pathname = `lectures/${input.courseId}/${id}.${VIDEO_TYPES[input.contentType]}`;
      await transaction(pool, async db => {
        await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,2))', [who.id]);
        await manager(db, who, input.courseId);
        const recent = (await db.query("SELECT count(*)::int AS count FROM audit_events WHERE actor_id=$1 AND action='video.reserve' AND created_at>now()-interval '1 day'", [who.id])).rows[0].count;
        if (recent >= 20) throw new HttpError(429, 'Доступно до 20 загрузок в сутки на аккаунт.');
        await db.query('INSERT INTO video_assets(id,course_id,uploaded_by,name,pathname,content_type,size,duration_seconds) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [id, input.courseId, who.id, input.name, pathname, input.contentType, input.size,input.durationSeconds]);
        await audit(db, who.id, 'video.reserve', id);
      });
      try { return { id, pathname, clientToken: await storage.token(pathname, input.contentType, input.size) }; }
      catch { await pool.query("DELETE FROM video_assets WHERE id=$1 AND status='pending'", [id]); throw new HttpError(502, 'Не удалось подключиться к Vercel Blob. Проверьте токен и публичный тип хранилища.'); }
    },
    async finalize(who: Actor, id: string) {
      const asset = (await pool.query('SELECT * FROM video_assets WHERE id=$1', [id])).rows[0];
      if (!asset) throw new HttpError(404, 'Загрузка не найдена');
      await manager(pool, who, asset.course_id);
      if (asset.status === 'ready') return assetView(asset);
      let metadata;
      try { metadata = await storage.head(asset.pathname); }
      catch { throw new HttpError(409, 'Файл пока не найден в хранилище. Завершите загрузку и повторите проверку.'); }
      const url = safeBlobUrl(metadata.url, asset.pathname);
      if (metadata.pathname !== asset.pathname || metadata.size !== Number(asset.size) || metadata.contentType !== asset.content_type) throw new HttpError(400, 'Размер или формат загруженного файла не совпадает с заявленным.');
      await transaction(pool, async db => { await manager(db, who, asset.course_id);
        await db.query("UPDATE video_assets SET status='ready',url=$2 WHERE id=$1", [id, url]); await audit(db, who.id, 'video.upload', id); });
      return assetView({ ...asset, url });
    },
    async remove(who: Actor, id: string) {
      // Keep course lock while checking references and deleting to prevent attaching a deleted file.
      await transaction(pool, async db => {
        const asset = (await db.query('SELECT * FROM video_assets WHERE id=$1', [id])).rows[0];
        if (!asset) throw new HttpError(404, 'Запись не найдена');
        await db.query('SELECT id FROM courses WHERE id=$1 FOR UPDATE', [asset.course_id]);
        await manager(db, who, asset.course_id);
        if ((await db.query('SELECT 1 FROM lessons WHERE video_asset_id=$1 LIMIT 1', [id])).rowCount) throw new HttpError(409, 'Видео уже используется в уроке.');
        if (asset.url) await storage.remove(asset.url);
        await db.query('DELETE FROM video_assets WHERE id=$1', [id]); await audit(db, who.id, 'video.delete', id);
      });
    },
    async getSummary(who: Actor, lessonId: string) {
      const lesson = await learningAccess(pool, who, lessonId, true);
      const editor = (who.role === 'teacher' && lesson.author_id === who.id);
      const row = (await pool.query('SELECT * FROM video_summaries WHERE lesson_id=$1', [lessonId])).rows[0];
      return row && (editor || (row.status === 'ready' && row.published)) ? summaryView(row) : null;
    },
    start(who: Actor, lessonId: string, input: z.infer<typeof summaryStartSchema>) {
      return transaction(pool, db => startSummary(db, who, lessonId, input));
    },
    async queueNewVideo(db: Database, who: Actor, lessonId: string, language: 'ru' | 'kk') {
      try {
        await startSummary(db, who, lessonId, {language, regenerate: false});
        return null;
      } catch (error) {
        // Saving a lesson still succeeds when the provider is unconfigured or its daily quota is exhausted.
        if (error instanceof HttpError && [400, 429, 503].includes(error.status)) return error.message;
        throw error;
      }
    },
    async step(who: Actor, lessonId: string, id: string) {
      await managedLesson(pool, who, lessonId);
      if (!capabilities().aiEnabled) throw new HttpError(503, 'ИИ не подключён. Добавьте GEMINI_API_KEY.');
      const lease = randomUUID();
      const state = await transaction(pool, async db => {
        const row = (await db.query('SELECT * FROM video_summaries WHERE lesson_id=$1 AND id=$2 FOR UPDATE', [lessonId, id])).rows[0];
        if (!row) throw new HttpError(409, 'Задача уже заменена. Обновите страницу.');
        if (row.status === 'ready' || row.status === 'failed') return { row, claimed: false };
        if (row.lease_token) {
          if (row.lease_until && row.lease_until > new Date()) return { row, claimed: false };
          // A terminated function may have already sent a paid request. Never silently issue it twice.
          const failed = (await db.query("UPDATE video_summaries SET status='failed',error='Предыдущий этап прервался. Запустите анализ заново.',lease_token=null,lease_until=null,updated_at=now() WHERE id=$1 RETURNING *", [id])).rows[0];
          return { row: failed, claimed: false };
        }
        await db.query("UPDATE video_summaries SET lease_token=$2,lease_until=now()+interval '5 minutes' WHERE id=$1", [id, lease]);
        return { row, claimed: true };
      });
      if (!state.claimed) return summaryView(state.row);
      try {
        const result = await ai.advance({ ...state.row, source_size: state.row.source_size === null ? null : Number(state.row.source_size), upload_offset: Number(state.row.upload_offset) });
        const saved = (await pool.query(`UPDATE video_summaries SET status=$3,upload_url=coalesce($4,upload_url),upload_offset=coalesce($5,upload_offset),
          file_name=coalesce($6,file_name),file_uri=coalesce($7,file_uri),markdown=coalesce($8,markdown),chapters=coalesce($9::jsonb,chapters),transcript=coalesce($10,transcript),
          lease_token=null,lease_until=null,updated_at=now() WHERE id=$1 AND lease_token=$2 RETURNING *`,
          [id, lease, result.status, result.uploadUrl ?? null, result.uploadOffset ?? null, result.fileName ?? null, result.fileUri ?? null, result.markdown ?? null, result.chapters ? JSON.stringify(result.chapters) : null, result.transcript ?? null])).rows[0];
        if (!saved) throw new HttpError(409, 'Задача уже изменилась. Обновите страницу.');
        if (result.status === 'ready') {
          await audit(pool, who.id, 'summary.ready', lessonId);
          if (saved.file_name) { await ai.removeFile(saved.file_name).catch(() => {}); }
        }
        return summaryView(saved);
      } catch (error) {
        const message = error instanceof HttpError ? error.message : 'Не удалось обработать видео. Проверьте формат записи и подключение, затем запустите анализ заново.';
        const failed = (await pool.query("UPDATE video_summaries SET status='failed',error=$3,lease_token=null,lease_until=null,updated_at=now() WHERE id=$1 AND lease_token=$2 RETURNING *", [id, lease, message])).rows[0];
        if (!failed) throw new HttpError(409, 'Задача уже изменилась. Обновите страницу.');
        if (failed.file_name) await ai.removeFile(failed.file_name).catch(() => {});
        return summaryView(failed);
      }
    },
    async save(who: Actor, lessonId: string, input: z.infer<typeof summaryPatchSchema>) {
      return transaction(pool, async db => {
        const lesson = await managedLesson(db, who, lessonId);
        if (input.chapters.some(chapter => chapter.seconds > lesson.duration * 60)) throw new HttpError(400, 'Таймкод выходит за длительность урока.');
        const row = (await db.query(`UPDATE video_summaries SET markdown=$3,chapters=$4,published=$5,transcript=coalesce($6,transcript),updated_at=now()
          WHERE lesson_id=$1 AND id=$2 AND status='ready' RETURNING *`, [lessonId, input.id, input.markdown, JSON.stringify([...input.chapters].sort((a, b) => a.seconds - b.seconds)), input.published, input.transcript ?? null])).rows[0];
        if (!row) throw new HttpError(409, 'Конспект ещё не готов или уже заменён. Обновите страницу.');
        await audit(db, who.id, input.published ? 'summary.publish' : 'summary.draft', lessonId); return summaryView(row);
      });
    },
  };
}
