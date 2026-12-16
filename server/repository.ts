import { randomUUID } from 'node:crypto';
import type { Database } from './db.js';
import type { Course, User, AdminUser, Lesson } from '../src/types/index.js';

export class HttpError extends Error { constructor(public status: number, message: string) { super(message); } }
export async function audit(db: Database, actorId: string | null, action: string, targetId?: string) {
  await db.query('INSERT INTO audit_events(id,actor_id,action,target_id) VALUES($1,$2,$3,$4)', [randomUUID(),actorId,action,targetId ?? null]);
}
export async function getUser(db: Database, id: string): Promise<User> {
  const result = await db.query('SELECT id,name,email,role,avatar,disabled,created_at,last_course_id,last_lesson_id FROM users WHERE id=$1', [id]);
  const row = result.rows[0];
  if (!row) throw new HttpError(404, 'Пользователь не найден');
  const [enrollments, progress, scores, notes, activity] = await Promise.all([
    db.query('SELECT course_id FROM enrollments WHERE user_id=$1 ORDER BY created_at', [id]),
    db.query('SELECT lesson_id FROM lesson_progress WHERE user_id=$1 ORDER BY completed_at', [id]),
    db.query('SELECT lesson_id,max(score)::int AS score FROM quiz_attempts WHERE user_id=$1 GROUP BY lesson_id', [id]),
    db.query('SELECT lesson_id,text FROM notes WHERE user_id=$1', [id]),
    db.query("SELECT to_char(completed_at AT TIME ZONE 'Asia/Qyzylorda','YYYY-MM-DD') AS day,count(*)::int AS count FROM lesson_progress WHERE user_id=$1 GROUP BY day", [id]),
  ]);
  const initials = (row.name as string).trim().split(/\s+/u).slice(0,2).map(part=>Array.from(part)[0]??'').join('').toUpperCase();
  return { id: row.id, name: row.name, email: row.email, role: row.role, avatar: row.avatar.trim() || initials || 'П', disabled: row.disabled,
    createdAt: row.created_at.toISOString(), enrolledCourses: enrollments.rows.map(r => r.course_id), completedLessons: progress.rows.map(r => r.lesson_id),
    quizScores: Object.fromEntries(scores.rows.map(r => [r.lesson_id,r.score])), notes: Object.fromEntries(notes.rows.map(r => [r.lesson_id,r.text])),
    activity: Object.fromEntries(activity.rows.map(r => [r.day,r.count])), ...(row.last_course_id && row.last_lesson_id ? {lastLesson:{courseId:row.last_course_id,lessonId:row.last_lesson_id}} : {}) };
}
export async function getAdminUsers(db: Database, id?: string): Promise<AdminUser[]> {
  const result = await db.query(`SELECT u.id,u.name,u.email,u.role,u.disabled,u.created_at,
    (SELECT count(*)::int FROM enrollments e WHERE e.user_id=u.id) AS enrolled_count,
    (SELECT count(*)::int FROM lesson_progress p WHERE p.user_id=u.id) AS completed_count
    FROM users u ${id ? 'WHERE u.id=$1' : ''} ORDER BY u.created_at DESC`, id ? [id] : []);
  return result.rows.map(r => ({id:r.id,name:r.name,email:r.email,role:r.role,disabled:r.disabled,createdAt:r.created_at.toISOString(),enrolledCount:r.enrolled_count,completedCount:r.completed_count}));
}
export type Identity = { id: string; role: string } | null;
export async function getCourses(db: Database, viewer: Identity, id?: string): Promise<Course[]> {
  const params: unknown[] = [viewer?.role ?? '',viewer?.id ?? ''];
  if (id) params.push(id);
  const rows = (await db.query(`SELECT c.*,u.name AS author,
    (SELECT count(*)::int FROM enrollments e WHERE e.course_id=c.id) AS students
    FROM courses c JOIN users u ON u.id=c.author_id
    WHERE (c.status='published' OR ($1='teacher' AND c.author_id=$2)) ${id ? 'AND c.id=$3' : ''}
    ORDER BY c.created_at DESC,c.id`, params)).rows;
  if (!rows.length) return [];
  const ids = rows.map(r=>r.id);
  const [modules,lessons,questions] = await Promise.all([
    db.query('SELECT * FROM modules WHERE course_id=ANY($1::text[]) ORDER BY position,id', [ids]),
    db.query('SELECT l.* FROM lessons l JOIN modules m ON m.id=l.module_id WHERE m.course_id=ANY($1::text[]) ORDER BY l.position,l.id', [ids]),
    db.query('SELECT q.* FROM quiz_questions q JOIN lessons l ON l.id=q.lesson_id JOIN modules m ON m.id=l.module_id WHERE m.course_id=ANY($1::text[]) ORDER BY q.position,q.id', [ids]),
  ]);
  return rows.map(c => {
    const reveal = (viewer?.role === 'teacher' && viewer.id === c.author_id);
    const courseModules = modules.rows.filter(m=>m.course_id===c.id).map(m=>({id:m.id,title:m.title,lessons:lessons.rows.filter(l=>l.module_id===m.id).map(l=>({
      id:l.id,title:l.title,duration:l.duration,type:l.type,...(l.content_text !== null ? {contentText:l.content_text} : {}),...(l.video_url ? {videoUrl:l.video_url} : {}),...(l.video_asset_id ? {videoAssetId:l.video_asset_id} : {}),
      ...(l.type==='quiz' ? {quiz:questions.rows.filter(q=>q.lesson_id===l.id).map(q=>({id:q.id,question:q.question,options:q.options,...(reveal?{correctAnswer:q.correct_answer,explanation:q.explanation}:{})}))} : {}),
    } as Lesson))}));
    const minutes = courseModules.flatMap(m=>m.lessons).reduce((s,l)=>s+l.duration,0);
    return {id:c.id,title:c.title,description:c.description,category:c.category,author:c.author,authorId:c.author_id,authorRole:c.author_role,
      duration: `${Math.floor(minutes/60) ? `${Math.floor(minutes/60)} ч ` : ''}${minutes%60 || !minutes ? `${minutes%60} мин` : ''}`.trim(),thumbnail:c.thumbnail,level:c.level,rating:0,students:c.students,featured:c.featured,status:c.status,createdAt:c.created_at.toISOString(),modules:courseModules};
  });
}
export async function getCourse(db: Database, viewer: Identity, id: string): Promise<Course> {
  const course = (await getCourses(db,viewer,id))[0]; if (!course) throw new HttpError(404,'Дисциплина не найдена'); return course;
}
export async function ownCourse(db: Database, viewer: Exclude<Identity,null>, id: string): Promise<void> {
  const c = (await db.query('SELECT c.author_id,u.role,u.disabled FROM courses c JOIN users u ON u.id=c.author_id WHERE c.id=$1 FOR SHARE OF u',[id])).rows[0];
  if (!c) throw new HttpError(404,'Дисциплина не найдена');
  if (viewer.role !== 'teacher' || c.author_id !== viewer.id || c.role !== 'teacher' || c.disabled) throw new HttpError(403,'Нет доступа к этой дисциплине');
}
export async function insertLesson(db: Database, moduleId: string, lesson: Lesson, position: number) {
  let videoUrl = lesson.videoUrl;
  if (lesson.videoAssetId) {
    const asset = (await db.query(`SELECT a.url,a.duration_seconds FROM video_assets a JOIN modules m ON m.course_id=a.course_id WHERE a.id=$1 AND m.id=$2 AND a.status='ready' FOR SHARE OF a`, [lesson.videoAssetId,moduleId])).rows[0];
    if (!asset || lesson.type !== 'video') throw new HttpError(400,'Выберите загруженное видео этой дисциплины');
    if (lesson.duration > 120) throw new HttpError(400,'Видеолекция должна быть не длиннее 120 минут');
    videoUrl = asset.url;
    lesson.duration = Math.ceil(asset.duration_seconds / 60);
  }
  await db.query('INSERT INTO lessons(id,module_id,title,duration,type,content_text,video_url,position,video_asset_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[lesson.id,moduleId,lesson.title,lesson.duration,lesson.type,lesson.contentText??null,videoUrl??null,position,lesson.videoAssetId??null]);
  for (const [i,q] of (lesson.quiz??[]).entries()) await db.query('INSERT INTO quiz_questions(id,lesson_id,question,options,correct_answer,explanation,position) VALUES($1,$2,$3,$4,$5,$6,$7)',[q.id,lesson.id,q.question,JSON.stringify(q.options),q.correctAnswer,q.explanation??'',i]);
}
export async function learningAccess(db: Database, viewer: Exclude<Identity,null>, lessonId: string, allowAuthor=false) {
  const l = (await db.query(`SELECT l.*,m.course_id,c.author_id,c.status,EXISTS(SELECT 1 FROM enrollments e WHERE e.course_id=c.id AND e.user_id=$2) AS enrolled
    FROM lessons l JOIN modules m ON m.id=l.module_id JOIN courses c ON c.id=m.course_id WHERE l.id=$1`,[lessonId,viewer.id])).rows[0];
  if (!l) throw new HttpError(404,'Урок не найден');
  if (allowAuthor && ((viewer.role==='teacher' && l.author_id===viewer.id))) return l;
  if (viewer.role!=='student') throw new HttpError(403,'Обучение доступно аккаунту студента');
  if (!l.enrolled) throw new HttpError(403,'Сначала запишитесь на дисциплину');
  if (l.status!=='published') throw new HttpError(403,'Дисциплина не опубликована');
  return l;
}
export async function issueCertificate(db: Database, userId: string, courseId: string) {
  const result = await db.query(`SELECT count(*)::int AS total,count(p.lesson_id)::int AS completed FROM lessons l JOIN modules m ON m.id=l.module_id LEFT JOIN lesson_progress p ON p.lesson_id=l.id AND p.user_id=$1 WHERE m.course_id=$2`,[userId,courseId]);
  if (result.rows[0].total>0 && result.rows[0].total===result.rows[0].completed) {
    await db.query('INSERT INTO certificates(id,user_id,course_id) VALUES($1,$2,$3) ON CONFLICT(user_id,course_id) DO NOTHING',[randomUUID(),userId,courseId]); return true;
  } return false;
}
