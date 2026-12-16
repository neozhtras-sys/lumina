import express, { type Request, type Response, type NextFunction } from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { existsSync } from 'node:fs';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { transaction, type Database } from './db.js';
import { hashPassword, verifyPassword, token, tokenHash, constantEqual } from './security.js';
import { HttpError, getUser, getAdminUsers, getCourse, getCourses, ownCourse, insertLesson, learningAccess, issueCertificate, audit, type Identity } from './repository.js';
import type { Lesson, QuizFeedback } from '../src/types/index.js';
import { PostgresRateLimitStore } from './rate-limit-store.js';
import { createManagedUser, updateManagedUser, resetManagedPassword } from './admin-users.js';
import { createMediaService, reserveSchema, summaryStartSchema, summaryPatchSchema, type MediaDependencies } from './media-service.js';

const email = z.string().trim().toLowerCase().email('Укажите корректный email').max(254);
const name = z.string().trim().min(2).max(100);
const password = z.string().min(10,'Пароль должен содержать от 10 символов').max(128);
const role = z.enum(['student','teacher','admin']);
const title = z.string().trim().min(2).max(200);
const httpsVideoUrl = z.string().url().max(2000).refine(value=>{try{return new URL(value).protocol==='https:';}catch{return false;}},'Видео должно использовать HTTPS');
const questionSchema = z.object({question:z.string().trim().min(1).max(3000),options:z.array(z.string().trim().min(1).max(2000)).min(2).max(10),correctAnswer:z.number().int().min(0),explanation:z.string().max(10000).optional()}).superRefine((q,ctx)=>{if(q.correctAnswer>=q.options.length)ctx.addIssue({code:z.ZodIssueCode.custom,message:'Правильный ответ должен быть одним из вариантов'});});
const lessonSchema = z.object({title,duration:z.number().int().min(1).max(1440),type:z.enum(['video','text','quiz']),contentText:z.string().max(100000).optional(),videoUrl:httpsVideoUrl.optional(),videoAssetId:z.string().uuid().optional(),summaryLanguage:z.enum(['ru','kk']).optional(),quiz:z.array(questionSchema).max(100).optional()}).superRefine((l,ctx)=>{
  if(l.type==='quiz' && !l.quiz?.length)ctx.addIssue({code:z.ZodIssueCode.custom,message:'Добавьте вопросы теста'});
  if(l.type==='text' && !l.contentText?.trim())ctx.addIssue({code:z.ZodIssueCode.custom,message:'Добавьте материал урока'});
  if(l.type==='video' && !l.videoUrl && !l.videoAssetId)ctx.addIssue({code:z.ZodIssueCode.custom,message:'Загрузите видео или добавьте ссылку'});
});
const status = z.enum(['draft','published','archived']);
const courseFields = {title,description:z.string().trim().min(10).max(10000),category:z.string().trim().min(2).max(100),level:z.string().trim().min(2).max(100),status:status.optional()};
const courseSchema = z.object({...courseFields,authorId:z.string().max(100).optional(),authorRole:z.string().trim().max(150).optional(),thumbnail:z.string().max(100).optional(),featured:z.boolean().optional(),modules:z.array(z.object({title,lessons:z.array(lessonSchema).max(200)})).max(100).default([])});
const patchCourseSchema = z.object({...courseFields,authorId:z.string().min(1).max(100).optional()}).partial();
type Session = {token_hash:string;csrf_token:string;user_id:string|null;expires_at:Date};
type Actor = Exclude<Identity,null>;
type Context = {session:Session|null; actor:Actor|null; rawToken:string|null};
const context = (res:Response):Context => res.locals.context;
const actor = (res:Response):Actor => { const value=context(res).actor; if(!value)throw new HttpError(401,'Войдите в аккаунт'); return value; };
const requireRole=(...roles:string[]) => (_req:Request,res:Response,next:NextFunction)=>{try{const current=actor(res).role;if(!roles.includes(current))throw new HttpError(403,'Недостаточно прав');next();}catch(e){next(e);}};
const route=(fn:(req:Request,res:Response)=>Promise<unknown>)=>(req:Request,res:Response,next:NextFunction)=>{Promise.resolve(fn(req,res)).catch(next);};
const idParam=(req:Request,key='id')=>String(req.params[key]);
const newLesson=(input:z.infer<typeof lessonSchema>):Lesson=>({...input,id:randomUUID(),quiz:input.quiz?.map(q=>({...q,id:randomUUID()}))});

export interface AppOptions { cookieSecure?:boolean; publicOrigin?:string; serveStatic?:boolean; rateLimit?:boolean; trustProxy?:boolean; sharedRateLimit?:boolean; media?:MediaDependencies }
export function createApp(pool:Pool, options:AppOptions={}) {
  const app=express();
  app.disable('x-powered-by');
  if(options.trustProxy)app.set('trust proxy',1);
  const secure=options.cookieSecure ?? (process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE==='true' : process.env.NODE_ENV==='production');
  const publicOrigin=options.publicOrigin ?? process.env.PUBLIC_ORIGIN ?? '';
  const dummyHash=hashPassword(token());
  app.use(helmet({contentSecurityPolicy:{directives:{defaultSrc:["'self'"],scriptSrc:["'self'"],styleSrc:["'self'","'unsafe-inline'",'https://fonts.googleapis.com'],fontSrc:["'self'",'https://fonts.gstatic.com','data:'],imgSrc:["'self'",'data:','https:'],mediaSrc:["'self'",'https:','blob:'],frameSrc:['https://www.youtube.com','https://www.youtube-nocookie.com'],connectSrc:["'self'",'https://*.blob.vercel-storage.com','https://blob.vercel-storage.com','https://vercel.com'],upgradeInsecureRequests:secure?[]:null}},crossOriginEmbedderPolicy:false,strictTransportSecurity:secure?{maxAge:15552000,includeSubDomains:false}:false}));
  app.use('/api',(req,res,next)=>{
    res.setHeader('Cache-Control','no-store');
    const origin=req.get('Origin'); const ownOrigin=`${req.protocol}://${req.get('host')}`;
    if(origin && origin!==ownOrigin && origin!==publicOrigin) return res.status(403).json({error:'Этот источник запроса не разрешён'});
    if(origin && publicOrigin && origin===publicOrigin){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Credentials','true');res.setHeader('Vary','Origin');res.setHeader('Access-Control-Allow-Headers','Content-Type, X-CSRF-Token');res.setHeader('Access-Control-Allow-Methods','GET, POST, PUT, PATCH, DELETE, OPTIONS');}
    if(req.method==='OPTIONS')return res.sendStatus(204);
    if(!['GET','HEAD'].includes(req.method) && req.get('Sec-Fetch-Site')==='cross-site')return res.status(403).json({error:'Межсайтовый запрос отклонён'});
    next();
  });
  app.use(express.json({limit:'2mb'}));
  const sharedLimits=options.sharedRateLimit ?? process.env.VERCEL==='1';
  if(options.rateLimit!==false)app.use('/api',rateLimit({windowMs:15*60*1000,limit:1500,standardHeaders:'draft-7',legacyHeaders:false,...(sharedLimits?{store:new PostgresRateLimitStore(pool,'api')}:{}),message:{error:'Слишком много запросов. Повторите позже.'}}));
  app.use('/api',(req,res,next)=>{void(async()=>{
    const raw=req.headers.cookie?.split(';').map(v=>v.trim()).find(v=>v.startsWith('lumina.sid='))?.slice('lumina.sid='.length);
    const rawToken=raw && /^[a-f0-9]{64}$/.test(raw)?raw:null;
    const session=rawToken?(await pool.query('SELECT * FROM sessions WHERE token_hash=$1 AND expires_at>now()',[tokenHash(rawToken)])).rows[0]??null:null;
    let current:Actor|null=null;
    if(session?.user_id){const u=(await pool.query('SELECT id,role FROM users WHERE id=$1 AND disabled=false',[session.user_id])).rows[0];if(u)current={id:u.id,role:u.role};else{await pool.query('DELETE FROM sessions WHERE token_hash=$1',[session.token_hash]);}}
    res.locals.context={session:session?.user_id&&!current?null:session,actor:current,rawToken} satisfies Context;
    if(!['GET','HEAD','OPTIONS'].includes(req.method)){
      const csrf=req.get('X-CSRF-Token');
      if(!session||!csrf||!constantEqual(csrf,session.csrf_token))throw new HttpError(403,'Сессия устарела. Обновите страницу и повторите действие.');
    }
  })().then(()=>next()).catch(next);});

  const setCookie=(res:Response,value:string,maxAge:number)=>res.cookie('lumina.sid',value,{httpOnly:true,sameSite:'lax',secure,path:'/',maxAge});
  async function rotate(db:Database,res:Response,userId:string|null) {
    const old=context(res).session;
    if(old)await db.query('DELETE FROM sessions WHERE token_hash=$1',[old.token_hash]);
    const value=token(),csrf=token(),maxAge=userId?7*86400000:3600000;
    await db.query('INSERT INTO sessions(token_hash,csrf_token,user_id,expires_at) VALUES($1,$2,$3,$4)',[tokenHash(value),csrf,userId,new Date(Date.now()+maxAge)]);
    setCookie(res,value,maxAge); return csrf;
  }
  const authLimit=rateLimit({windowMs:15*60*1000,limit:25,standardHeaders:'draft-7',legacyHeaders:false,...(sharedLimits?{store:new PostgresRateLimitStore(pool,'auth')}:{}),message:{error:'Слишком много попыток входа. Попробуйте через 15 минут.'}});
  if(options.rateLimit!==false)app.use(['/api/auth/login','/api/auth/register'],authLimit);
  app.get('/api/health',route(async(_req,res)=>{await pool.query('SELECT 1');res.json({status:'ok',database:'postgresql'});}));
  app.get('/api/internal/cleanup',route(async(req,res)=>{
    const secret=process.env.CRON_SECRET;
    if(!secret || !constantEqual(req.get('Authorization')??'',`Bearer ${secret}`))throw new HttpError(401,'Нет доступа');
    const result=await transaction(pool,async db=>{
      const sessions=await db.query('DELETE FROM sessions WHERE expires_at<now()');
      const limits=await db.query('DELETE FROM rate_limits WHERE reset_at<now()');
      return{sessions:sessions.rowCount,rateLimits:limits.rowCount};
    });res.json({ok:true,removed:result});
  }));
  app.get('/api/auth/csrf',route(async(_req,res)=>{const current=context(res).session;res.json({csrfToken:current?.csrf_token??await rotate(pool,res,null)});}));
  app.get('/api/auth/me',route(async(_req,res)=>{const u=context(res).actor;res.json({user:u?await getUser(pool,u.id):null});}));
  app.post('/api/auth/register',route(async(req,res)=>{
    const input=z.object({name,email,password}).parse(req.body);const id=randomUUID(),hash=await hashPassword(input.password);
    await transaction(pool,async db=>{await db.query('INSERT INTO users(id,name,email,password_hash,role) VALUES($1,$2,$3,$4,\'student\')',[id,input.name,input.email,hash]);await rotate(db,res,id);await audit(db,id,'auth.register',id);});
    res.status(201).json({user:await getUser(pool,id)});
  }));
  app.post('/api/auth/login',route(async(req,res)=>{
    const input=z.object({email,password:z.string().min(1).max(128)}).parse(req.body);
    const user=(await pool.query('SELECT * FROM users WHERE email=$1',[input.email])).rows[0];
    const valid=await verifyPassword(input.password,user?.password_hash??await dummyHash);
    if(!user||!valid||user.disabled)throw new HttpError(401,'Неверный email или пароль');
    await transaction(pool,async db=>{const locked=(await db.query('SELECT disabled,password_hash FROM users WHERE id=$1 FOR UPDATE',[user.id])).rows[0];if(!locked||locked.disabled||locked.password_hash!==user.password_hash)throw new HttpError(401,'Аккаунт недоступен. Повторите вход.');await rotate(db,res,user.id);await audit(db,user.id,'auth.login',user.id);});
    res.json({user:await getUser(pool,user.id)});
  }));
  app.post('/api/auth/logout',route(async(_req,res)=>{const current=context(res);if(current.session)await pool.query('DELETE FROM sessions WHERE token_hash=$1',[current.session.token_hash]);res.clearCookie('lumina.sid',{httpOnly:true,sameSite:'lax',secure,path:'/'});res.sendStatus(204);}));
  app.patch('/api/auth/profile',route(async(req,res)=>{const u=actor(res),input=z.object({name,email}).parse(req.body);await transaction(pool,async db=>{await db.query('UPDATE users SET name=$1,email=$2 WHERE id=$3',[input.name,input.email,u.id]);await audit(db,u.id,'profile.update',u.id);});res.json({user:await getUser(pool,u.id)});}));
  app.post('/api/auth/password',route(async(req,res)=>{
    const u=actor(res),input=z.object({currentPassword:z.string().min(1).max(128),newPassword:password}).parse(req.body);
    const user=(await pool.query('SELECT password_hash FROM users WHERE id=$1',[u.id])).rows[0];if(!await verifyPassword(input.currentPassword,user.password_hash))throw new HttpError(400,'Текущий пароль неверен');
    const hash=await hashPassword(input.newPassword);await transaction(pool,async db=>{const locked=(await db.query('SELECT password_hash FROM users WHERE id=$1 FOR UPDATE',[u.id])).rows[0];if(locked.password_hash!==user.password_hash)throw new HttpError(409,'Пароль уже изменился. Войдите повторно.');await db.query('UPDATE users SET password_hash=$1 WHERE id=$2',[hash,u.id]);await db.query('DELETE FROM sessions WHERE user_id=$1',[u.id]);await audit(db,u.id,'password.change',u.id);});res.clearCookie('lumina.sid',{httpOnly:true,sameSite:'lax',secure,path:'/'});res.sendStatus(204);
  }));

  const media = createMediaService(pool, options.media);
  async function saveLesson(db: Database, who: Actor, moduleId: string, input: z.infer<typeof lessonSchema>, position: number) {
    const lesson = newLesson(input);
    await insertLesson(db, moduleId, lesson, position);
    const analysisNotice = lesson.type === 'video'
      ? await media.queueNewVideo(db, who, lesson.id, input.summaryLanguage ?? 'ru')
      : null;
    return {lessonId: lesson.id, analysisNotice};
  }
  app.get('/api/courses',route(async(_req,res)=>{res.json({courses:await getCourses(pool,context(res).actor)});}));
  app.get('/api/courses/:id',route(async(req,res)=>{res.json({course:await getCourse(pool,context(res).actor,idParam(req))});}));
  app.post('/api/courses',requireRole('teacher'),route(async(req,res)=>{
    const u=actor(res),input=courseSchema.parse(req.body),id=randomUUID();
    const authorId=u.id;
    await transaction(pool,async db=>{
      const author=(await db.query('SELECT role,disabled FROM users WHERE id=$1 FOR SHARE',[authorId])).rows[0];if(!author||author.disabled||author.role!=='teacher')throw new HttpError(403,'Создавать дисциплины может активный преподаватель');
      if(input.status==='published'&&!input.modules.some(m=>m.lessons.length))throw new HttpError(400,'Перед публикацией добавьте хотя бы один урок');
      await db.query('INSERT INTO courses(id,title,description,category,author_id,author_role,thumbnail,level,featured,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[id,input.title,input.description,input.category,authorId,input.authorRole??'Преподаватель',input.thumbnail??'code',input.level,input.featured??false,input.status??'draft']);
      for(const [i,m]of input.modules.entries()){const moduleId=randomUUID();await db.query('INSERT INTO modules(id,course_id,title,position) VALUES($1,$2,$3,$4)',[moduleId,id,m.title,i]);for(const [j,l]of m.lessons.entries())await saveLesson(db,u,moduleId,l,j);}
      await audit(db,u.id,'course.create',id);
    });res.status(201).json({course:await getCourse(pool,u,id)});
  }));
  app.patch('/api/courses/:id',requireRole('teacher'),route(async(req,res)=>{
    const u=actor(res),id=idParam(req),input=patchCourseSchema.parse(req.body);await ownCourse(pool,u,id);
    if(input.authorId)throw new HttpError(403,'Нельзя изменить авторство дисциплины');
    await transaction(pool,async db=>{
      await db.query('SELECT id FROM courses WHERE id=$1 FOR UPDATE',[id]);
      await ownCourse(db,u,id);
      if(input.status==='published'){const count=(await db.query('SELECT count(*)::int AS count FROM lessons l JOIN modules m ON m.id=l.module_id WHERE m.course_id=$1',[id])).rows[0].count;if(!count)throw new HttpError(400,'Перед публикацией добавьте хотя бы один урок');}
      const values:unknown[]=[],fields:string[]=[];for(const [key,value]of Object.entries(input)){values.push(value);fields.push(`${key==='authorId'?'author_id':key}=$${values.length}`);}if(fields.length){values.push(id);await db.query(`UPDATE courses SET ${fields.join(',')} WHERE id=$${values.length}`,values);}await audit(db,u.id,'course.update',id);
    });res.json({course:await getCourse(pool,u,id)});
  }));
  app.delete('/api/courses/:id',requireRole('teacher'),route(async(req,res)=>{const u=actor(res),id=idParam(req);await transaction(pool,async db=>{await db.query('SELECT id FROM courses WHERE id=$1 FOR UPDATE',[id]);await ownCourse(db,u,id);await db.query("UPDATE courses SET status='archived' WHERE id=$1",[id]);await audit(db,u.id,'course.archive',id);});res.sendStatus(204);}));
  app.post('/api/courses/:id/modules',requireRole('teacher'),route(async(req,res)=>{const u=actor(res),id=idParam(req),input=z.object({title}).parse(req.body);await transaction(pool,async db=>{await db.query('SELECT id FROM courses WHERE id=$1 FOR UPDATE',[id]);await ownCourse(db,u,id);await db.query('INSERT INTO modules(id,course_id,title,position) SELECT $1,$2,$3,coalesce(max(position),-1)+1 FROM modules WHERE course_id=$2',[randomUUID(),id,input.title]);await audit(db,u.id,'module.create',id);});res.status(201).json({course:await getCourse(pool,u,id)});}));
  app.post('/api/courses/:id/modules/:moduleId/lessons', requireRole('teacher'), route(async (req, res) => {
    const who = actor(res), id = idParam(req), moduleId = idParam(req, 'moduleId');
    const input = lessonSchema.parse(req.body);
    const saved = await transaction(pool, async db => {
      await db.query('SELECT id FROM courses WHERE id=$1 FOR UPDATE', [id]);
      await ownCourse(db, who, id);
      const module = await db.query('SELECT id FROM modules WHERE id=$1 AND course_id=$2 FOR UPDATE', [moduleId, id]);
      if (!module.rowCount) throw new HttpError(404, 'Модуль не найден');
      const position = (await db.query('SELECT coalesce(max(position),-1)+1 AS position FROM lessons WHERE module_id=$1', [moduleId])).rows[0].position;
      const result = await saveLesson(db, who, moduleId, input, position);
      await audit(db, who.id, 'lesson.create', id);
      return result;
    });
    res.status(201).json({course: await getCourse(pool, who, id), ...saved});
  }));
  app.get('/api/teacher/overview',requireRole('teacher'),route(async(_req,res)=>{const u=actor(res);const r=(await pool.query(`SELECT (SELECT count(DISTINCT e.user_id)::int FROM enrollments e JOIN courses c ON c.id=e.course_id WHERE c.author_id=$1) AS students,(SELECT count(*)::int FROM courses c WHERE c.author_id=$1) AS courses,(SELECT count(*)::int FROM lessons l JOIN modules m ON m.id=l.module_id JOIN courses c ON c.id=m.course_id WHERE c.author_id=$1) AS lessons`,[u.id])).rows[0];res.json(r);}));

  app.get('/api/media/capabilities',requireRole('teacher'),route(async(_req,res)=>res.json(media.capabilities())));
  app.get('/api/media',requireRole('teacher'),route(async(req,res)=>res.json({assets:await media.list(actor(res),z.string().min(1).max(100).parse(req.query.courseId))})));
  app.post('/api/media/uploads',requireRole('teacher'),route(async(req,res)=>res.status(201).json(await media.reserve(actor(res),reserveSchema.parse(req.body)))));
  app.post('/api/media/:id/finalize',requireRole('teacher'),route(async(req,res)=>res.json({asset:await media.finalize(actor(res),idParam(req))})));
  app.delete('/api/media/:id',requireRole('teacher'),route(async(req,res)=>{await media.remove(actor(res),idParam(req));res.sendStatus(204);}));
  app.get('/api/lessons/:id/summary',requireRole('student','teacher'),route(async(req,res)=>res.json({summary:await media.getSummary(actor(res),idParam(req))})));
  app.post('/api/lessons/:id/summary/start',requireRole('teacher'),route(async(req,res)=>res.json({summary:await media.start(actor(res),idParam(req),summaryStartSchema.parse(req.body))})));
  app.post('/api/lessons/:id/summary/step',requireRole('teacher'),route(async(req,res)=>{const input=z.object({id:z.string().uuid()}).strict().parse(req.body);res.json({summary:await media.step(actor(res),idParam(req),input.id)});}));
  app.patch('/api/lessons/:id/summary',requireRole('teacher'),route(async(req,res)=>res.json({summary:await media.save(actor(res),idParam(req),summaryPatchSchema.parse(req.body))})));
  registerLearning(app,pool);
  registerAdmin(app,pool);
  app.use('/api',(_req,res)=>res.status(404).json({error:'API маршрут не найден'}));
  if(options.serveStatic!==false){const dist=path.resolve('dist');if(existsSync(dist)){app.use(express.static(dist,{index:false}));app.get('/{*path}',(_req,res)=>res.sendFile(path.join(dist,'index.html')));}}
  app.use((error:unknown,_req:Request,res:Response,_next:NextFunction)=>{
    if(error instanceof HttpError)return res.status(error.status).json({error:error.message});
    if(error instanceof z.ZodError)return res.status(400).json({error:error.issues[0]?.message??'Проверьте заполнение формы'});
    if(typeof error==='object'&&error){const e=error as {code?:string;status?:number;type?:string};if(e.code==='23505')return res.status(409).json({error:'Эта запись уже существует (проверьте email)'});if(e.code==='23503')return res.status(400).json({error:'Связанная запись не существует'});if(e.type==='entity.parse.failed')return res.status(400).json({error:'Некорректный JSON'});if(e.type==='entity.too.large')return res.status(413).json({error:'Слишком большой запрос'});}
    console.error('Request failed',error instanceof Error?error.name:'UnknownError');res.status(500).json({error:'Ошибка сервера. Повторите попытку позже.'});
  });
  return app;
}

function registerLearning(app:ReturnType<typeof express>,pool:Pool) {
  app.post('/api/courses/:id/enroll',requireRole('student'),route(async(req,res)=>{
    const u=actor(res),id=idParam(req);
    await transaction(pool,async db=>{const course=(await db.query('SELECT status FROM courses WHERE id=$1 FOR SHARE',[id])).rows[0];if(!course)throw new HttpError(404,'Дисциплина не найдена');if(course.status!=='published')throw new HttpError(403,'Дисциплина не опубликована');const created=await db.query('INSERT INTO enrollments(user_id,course_id) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING user_id',[u.id,id]);if(created.rowCount)await audit(db,u.id,'course.enroll',id);});res.json({user:await getUser(pool,u.id)});
  }));
  app.post('/api/lessons/:id/complete',requireRole('student'),route(async(req,res)=>{
    const u=actor(res),id=idParam(req);
    await transaction(pool,async db=>{
      await db.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[u.id]);
      const lesson=await learningAccess(db,u,id);
      if(lesson.type==='quiz'){const score=(await db.query('SELECT coalesce(max(score),0)::int AS score FROM quiz_attempts WHERE user_id=$1 AND lesson_id=$2',[u.id,id])).rows[0].score;if(score<70)throw new HttpError(409,'Сначала пройдите тест минимум на 70%');}
      const inserted=await db.query('INSERT INTO lesson_progress(user_id,lesson_id) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING lesson_id',[u.id,id]);
      if(inserted.rowCount)await audit(db,u.id,'lesson.complete',id);
      await issueCertificate(db,u.id,lesson.course_id);
    });res.json({user:await getUser(pool,u.id)});
  }));
  app.put('/api/lessons/:id/note',requireRole('student'),route(async(req,res)=>{
    const u=actor(res),id=idParam(req),input=z.object({text:z.string().max(50000)}).parse(req.body);await learningAccess(pool,u,id);
    await pool.query('INSERT INTO notes(user_id,lesson_id,text) VALUES($1,$2,$3) ON CONFLICT(user_id,lesson_id) DO UPDATE SET text=excluded.text,updated_at=now()',[u.id,id,input.text]);res.json({user:await getUser(pool,u.id)});
  }));
  app.put('/api/progress/last-lesson',requireRole('student'),route(async(req,res)=>{
    const u=actor(res),input=z.object({courseId:z.string().max(100),lessonId:z.string().max(100)}).parse(req.body),lesson=await learningAccess(pool,u,input.lessonId);
    if(lesson.course_id!==input.courseId)throw new HttpError(400,'Урок не принадлежит этой дисциплине');
    await pool.query('UPDATE users SET last_course_id=$1,last_lesson_id=$2 WHERE id=$3',[input.courseId,input.lessonId,u.id]);res.json({user:await getUser(pool,u.id)});
  }));
  app.post('/api/lessons/:id/quiz/check',requireRole('student','teacher'),route(async(req,res)=>{
    const u=actor(res),id=idParam(req),input=z.object({questionId:z.string().max(100),answer:z.number().int().min(0).max(9)}).parse(req.body),lesson=await learningAccess(pool,u,id,true);
    if(lesson.type!=='quiz')throw new HttpError(400,'Это не тест');
    const question=(await pool.query('SELECT * FROM quiz_questions WHERE id=$1 AND lesson_id=$2',[input.questionId,id])).rows[0];
    if(!question)throw new HttpError(404,'Вопрос не найден');if(input.answer>=question.options.length)throw new HttpError(400,'Такого варианта ответа нет');
    res.json({correct:input.answer===question.correct_answer,correctAnswer:question.correct_answer,explanation:question.explanation} satisfies QuizFeedback);
  }));
  app.post('/api/lessons/:id/quiz/submit',requireRole('student'),route(async(req,res)=>{
    const u=actor(res),id=idParam(req),input=z.object({answers:z.array(z.number().int().min(0).max(9)).min(1).max(100)}).parse(req.body);
    const result=await transaction(pool,async db=>{
      await db.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[u.id]);const lesson=await learningAccess(db,u,id);
      if(lesson.type!=='quiz')throw new HttpError(400,'Это не тест');
      const questions=(await db.query('SELECT * FROM quiz_questions WHERE lesson_id=$1 ORDER BY position,id',[id])).rows;
      if(!questions.length||questions.length!==input.answers.length)throw new HttpError(400,'Ответьте на все вопросы теста');
      if(questions.some((q,i)=>input.answers[i]>=q.options.length))throw new HttpError(400,'Один из вариантов ответа недопустим');
      const results=questions.map((q,i)=>({questionId:q.id,correct:input.answers[i]===q.correct_answer,correctAnswer:q.correct_answer as number,explanation:q.explanation as string}));
      // Never round a result below the pass threshold up to 70%.
      const correctCount=results.filter(r=>r.correct).length,score=Math.floor(correctCount*100/questions.length),passed=score>=70;
      await db.query('INSERT INTO quiz_attempts(id,user_id,lesson_id,answers,score) VALUES($1,$2,$3,$4,$5)',[randomUUID(),u.id,id,JSON.stringify(input.answers),score]);
      if(passed){await db.query('INSERT INTO lesson_progress(user_id,lesson_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[u.id,id]);await issueCertificate(db,u.id,lesson.course_id);}
      await audit(db,u.id,'quiz.submit',id);return{score,passed,correctCount,total:questions.length,results};
    });res.json({...result,user:await getUser(pool,u.id)});
  }));
  app.get('/api/certificates/:courseId/download',requireRole('student'),route(async(req,res)=>{
    const u=actor(res),courseId=idParam(req,'courseId');
    const certificate=await transaction(pool,async db=>{
      await db.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[u.id]);
      const course=(await db.query('SELECT c.title,u.name FROM courses c JOIN enrollments e ON e.course_id=c.id JOIN users u ON u.id=e.user_id WHERE c.id=$1 AND e.user_id=$2',[courseId,u.id])).rows[0];
      if(!course)throw new HttpError(404,'Запись на дисциплину не найдена');
      if(!await issueCertificate(db,u.id,courseId))throw new HttpError(409,'Для сертификата завершите все уроки');
      const issued=(await db.query('SELECT id,issued_at FROM certificates WHERE user_id=$1 AND course_id=$2',[u.id,courseId])).rows[0];
      return{...issued,name:course.name,title:course.title};
    });
    const escape=(value:string)=>value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
    const date=new Intl.DateTimeFormat('ru-RU',{timeZone:'Asia/Qyzylorda',year:'numeric',month:'long',day:'numeric'}).format(certificate.issued_at);
    res.setHeader('Content-Type','image/svg+xml; charset=utf-8');res.setHeader('Content-Disposition','attachment; filename="lumina-certificate.svg"');
    res.send(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1100" viewBox="0 0 1600 1100"><rect width="1600" height="1100" fill="#f8fafc"/><rect x="40" y="40" width="1520" height="1020" rx="24" fill="white" stroke="#6366f1" stroke-width="4"/><g font-family="Arial,sans-serif" text-anchor="middle" fill="#1e293b"><text x="800" y="170" font-size="40" fill="#6366f1">LUMINA · УЧЕБНАЯ ПЛАТФОРМА</text><text x="800" y="310" font-size="68">СЕРТИФИКАТ</text><text x="800" y="395" font-size="28">об успешном прохождении дисциплины</text><text x="800" y="540" font-size="48">${escape(certificate.name)}</text><text x="800" y="650" font-size="34">${escape(certificate.title)}</text><text x="800" y="760" font-size="26">Все уроки завершены, контрольные тесты пройдены</text><text x="800" y="870" font-size="25">${escape(date)}</text><text x="800" y="975" font-size="18" fill="#64748b">Учебный проект · № ${escape(certificate.id)}</text></g></svg>`);
  }));
}
function registerAdmin(app:ReturnType<typeof express>,pool:Pool) {
  app.use('/api/admin',requireRole('admin','superadmin'));
  app.get('/api/admin/overview',requireRole('admin'),route(async(_req,res)=>{
    const stats=(await pool.query(`SELECT (SELECT count(*)::int FROM users) AS users,(SELECT count(*)::int FROM users WHERE role='student') AS students,(SELECT count(*)::int FROM users WHERE role='teacher') AS teachers,(SELECT count(*)::int FROM courses) AS courses,(SELECT count(*)::int FROM enrollments) AS enrollments,(SELECT count(*)::int FROM lesson_progress) AS "completedLessons"`)).rows[0];res.json({stats});
  }));
  app.get('/api/admin/users',route(async(_req,res)=>{res.json({users:await getAdminUsers(pool)});}));
  app.post('/api/admin/users',requireRole('admin'),route(async(req,res)=>{
    const u=actor(res),input=z.object({name,email,password,role}).strict().parse(req.body);
    const id=await createManagedUser(pool,u,input);
    res.status(201).json({user:(await getAdminUsers(pool,id))[0]});
  }));
  app.patch('/api/admin/users/:id',route(async(req,res)=>{
    const u=actor(res),id=idParam(req),input=z.object({name:name.optional(),email:email.optional(),role:role.optional(),disabled:z.boolean().optional()}).strict().parse(req.body);
    await updateManagedUser(pool,u,id,input);
    res.json({user:(await getAdminUsers(pool,id))[0]});
  }));
  app.post('/api/admin/users/:id/reset-password',requireRole('admin'),route(async(req,res)=>{
    const u=actor(res),id=idParam(req),input=z.object({password}).strict().parse(req.body);
    await resetManagedPassword(pool,u,id,input.password);res.sendStatus(204);
  }));
  app.get('/api/admin/learning',requireRole('admin'),route(async(_req,res)=>{
    const rows=(await pool.query(`SELECT e.user_id,e.course_id,u.name AS student_name,c.title AS course_title,
      (SELECT count(*)::int FROM lessons l JOIN modules m ON m.id=l.module_id WHERE m.course_id=c.id) AS total_lessons,
      (SELECT count(*)::int FROM lesson_progress p JOIN lessons l ON l.id=p.lesson_id JOIN modules m ON m.id=l.module_id WHERE p.user_id=u.id AND m.course_id=c.id) AS completed_lessons,
      greatest(e.created_at,(SELECT max(p.completed_at) FROM lesson_progress p JOIN lessons l ON l.id=p.lesson_id JOIN modules m ON m.id=l.module_id WHERE p.user_id=u.id AND m.course_id=c.id),(SELECT max(q.created_at) FROM quiz_attempts q JOIN lessons l ON l.id=q.lesson_id JOIN modules m ON m.id=l.module_id WHERE q.user_id=u.id AND m.course_id=c.id)) AS last_activity
      FROM enrollments e JOIN users u ON u.id=e.user_id JOIN courses c ON c.id=e.course_id ORDER BY last_activity DESC`)).rows;
    res.json({enrollments:rows.map(r=>({id:`${r.user_id}:${r.course_id}`,studentId:r.user_id,studentName:r.student_name,courseId:r.course_id,courseTitle:r.course_title,totalLessons:r.total_lessons,completedLessons:r.completed_lessons,progress:r.total_lessons?Math.round(r.completed_lessons/r.total_lessons*100):0,lastActivity:r.last_activity?.toISOString()??null}))});
  }));
  app.get('/api/admin/audit',requireRole('admin'),route(async(_req,res)=>{const rows=(await pool.query('SELECT a.id,u.name AS actor_name,a.action,a.target_id,a.created_at FROM audit_events a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.created_at DESC LIMIT 200')).rows;res.json({events:rows.map(r=>({id:r.id,actorName:r.actor_name??'Система',action:r.action,targetId:r.target_id??'',createdAt:r.created_at.toISOString()}))});}));
}
