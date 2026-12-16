import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import pg from 'pg';
import { createApp } from '../server/app.js';
import { migrate } from '../server/migrate.js';
import { seed } from '../server/seed.js';
import type { User, Course } from '../src/types/index.js';
import handler from '../api/index.js';
import * as serverlessRuntime from '../server/vercel.js';
import { PostgresRateLimitStore } from '../server/rate-limit-store.js';
import { copyDatabase } from '../server/copy-database.js';
import { schema as legacySchema } from '../server/schema.js';
import { createManagedUser } from '../server/admin-users.js';

// This suite uses an actual isolated PostgreSQL database. It never truncates the application database.
const connectionString=process.env.TEST_DATABASE_URL;
if(!connectionString || new URL(connectionString).pathname!=='/lumina_test')throw new Error('Integration tests require TEST_DATABASE_URL pointing exactly to lumina_test');
const pool=new pg.Pool({connectionString,max:8,connectionTimeoutMillis:10000});
const options={cookieSecure:false,serveStatic:false,rateLimit:false};
const app=createApp(pool,options);
type Agent=ReturnType<typeof request.agent>;
const staff=request.agent(app),admin=request.agent(app),student=request.agent(app),secondDevice=request.agent(app),outsider=request.agent(app),teacherA=request.agent(app),teacherB=request.agent(app);
const freshPassword=()=>`A!${randomBytes(24).toString('base64url')}`;
const adminPassword=freshPassword(),studentPassword=freshPassword(),teacherPassword=freshPassword();
let adminId='',studentId='',teacherAId='',teacherBId='',ownCourseId='';
let course:Course,normalLessonId='',quizLessonId='';
const priorAdmin={email:process.env.ADMIN_EMAIL,name:process.env.ADMIN_NAME,password:process.env.ADMIN_PASSWORD,courseSeed:process.env.COURSE_SEED};

async function csrf(client:Agent){const response=await client.get('/api/auth/csrf').expect(200);return response.body.csrfToken as string;}
async function mutate(client:Agent,method:'post'|'put'|'patch'|'delete',url:string,body?:unknown){const value=await csrf(client);return client[method](url).set('X-CSRF-Token',value).send(body);}
async function login(client:Agent,email:string,password:string){return mutate(client,'post','/api/auth/login',{email,password});}
async function createUser(input:{name:string;email:string;password:string;role:string}) {
  const registered=await mutate(request.agent(app),'post','/api/auth/register',input);
  expect(registered.status).toBe(201);
  const user=registered.body.user;
  if (input.role !== 'student') {
    expect((await mutate(admin,'patch',`/api/admin/users/${user.id}`,{role:input.role})).status).toBe(200);
  }
  return user as {id:string};
}
async function correctAnswers(lessonId:string){return(await pool.query('SELECT correct_answer FROM quiz_questions WHERE lesson_id=$1 ORDER BY position,id',[lessonId])).rows.map(r=>r.correct_answer as number);}

describe('Express + actual PostgreSQL integration',()=>{
  beforeAll(async()=>{
    const dbName=(await pool.query('SELECT current_database() AS name')).rows[0].name;
    if(dbName!=='lumina_test')throw new Error('Refusing to modify a database other than lumina_test');
    process.env.ADMIN_EMAIL='integrationadmin@lumina.test';process.env.ADMIN_NAME='Тест әкім';process.env.ADMIN_PASSWORD=adminPassword;process.env.COURSE_SEED='true';
    await migrate(pool);
    await pool.query('TRUNCATE video_summaries,video_assets,rate_limits,audit_events,certificates,sessions,notes,quiz_attempts,lesson_progress,enrollments,quiz_questions,lessons,modules,courses,users');
    await seed(pool);
    const logged=await login(admin,'integrationadmin@lumina.test',adminPassword);expect(logged.status).toBe(200);adminId=logged.body.user.id;
    const staffPassword=freshPassword();
    await createUser({name:'Администратор',email:'staff@lumina.test',password:staffPassword,role:'admin'});
    expect((await login(staff,'staff@lumina.test',staffPassword)).status).toBe(200);
    teacherAId=(await createUser({name:'Айдана Тест',email:'teacher.a@lumina.test',password:teacherPassword,role:'teacher'})).id;
    teacherBId=(await createUser({name:'Әлихан Тест',email:'teacher.b@lumina.test',password:teacherPassword,role:'teacher'})).id;
    expect((await login(teacherA,'teacher.a@lumina.test',teacherPassword)).status).toBe(200);
    expect((await login(teacherB,'teacher.b@lumina.test',teacherPassword)).status).toBe(200);
    const catalog=await request(app).get('/api/courses').expect(200);course=catalog.body.courses.find((c:Course)=>c.id==='oop');
    normalLessonId=course.modules.flatMap(m=>m.lessons).find(l=>l.type==='text')!.id;
    quizLessonId=course.modules.flatMap(m=>m.lessons).find(l=>l.type==='quiz')!.id;
  },60000);
  afterAll(async()=>{
    for(const[key,value]of Object.entries({ADMIN_EMAIL:priorAdmin.email,ADMIN_NAME:priorAdmin.name,ADMIN_PASSWORD:priorAdmin.password,COURSE_SEED:priorAdmin.courseSeed})){if(value===undefined)delete process.env[key];else process.env[key]=value;}
    await pool.end();
  });

  it('uses PostgreSQL health, secure session attributes, CSRF, Origin and JSON 404',async()=>{
    const health=await request(app).get('/api/health').expect(200);expect(health.body.database).toBe('postgresql');
    const anonymous=request.agent(app);const initial=await anonymous.get('/api/auth/csrf').expect(200);
    expect(initial.body.csrfToken).toMatch(/^[a-f0-9]{64}$/);
    const cookie=String(initial.headers['set-cookie']);expect(cookie).toContain('lumina.sid=');expect(cookie).toContain('HttpOnly');expect(cookie).toContain('SameSite=Lax');expect(cookie).not.toContain('Secure');
    await anonymous.post('/api/auth/login').send({email:'nobody@lumina.test',password:'anything'}).expect(403);
    await anonymous.post('/api/auth/login').set('X-CSRF-Token',initial.body.csrfToken).set('Origin','https://evil.example').send({email:'nobody@lumina.test',password:'anything'}).expect(403);
    await anonymous.post('/api/auth/login').set('X-CSRF-Token',initial.body.csrfToken).set('Sec-Fetch-Site','cross-site').send({email:'nobody@lumina.test',password:'anything'}).expect(403);
    const missing=await request(app).get('/api/this-route-does-not-exist').expect(404);expect(missing.headers['content-type']).toContain('application/json');expect(missing.body.error).toBeTypeOf('string');
  });

  it('registers students only, normalizes emails and enforces password and roles',async()=>{
    const tooShort=await mutate(student,'post','/api/auth/register',{name:'Аружан Тест',email:'short@lumina.test',password:'short'});expect(tooShort.status).toBe(400);
    const created=await mutate(student,'post','/api/auth/register',{name:'Аружан Тест',email:'STUDENT@LUMINA.TEST',password:studentPassword,role:'admin'});
    expect(created.status).toBe(201);expect(created.body.user.role).toBe('student');expect(created.body.user.email).toBe('student@lumina.test');expect(created.body.user.avatar).toBe('АТ');studentId=created.body.user.id;
    expect((await admin.get('/api/auth/me').expect(200)).body.user.avatar).toBe('ТӘ');
    const duplicate=await mutate(request.agent(app),'post','/api/auth/register',{name:'Дубликат',email:'Student@Lumina.Test',password:freshPassword()});expect(duplicate.status).toBe(409);
    await student.get('/api/admin/users').expect(403);
    const outsiderCreated=await mutate(outsider,'post','/api/auth/register',{name:'Данияр Тест',email:'outsider@lumina.test',password:freshPassword()});expect(outsiderCreated.status).toBe(201);
    const invalidRole=await mutate(staff,'post','/api/admin/users',{name:'Неверная роль',email:'invalid@lumina.test',password:freshPassword(),role:'superadmin'});expect(invalidRole.status).toBe(400);
  });

  it('shares enrollment, completion and notes across independent devices and isolates other users',async()=>{
    expect((await login(secondDevice,'student@lumina.test',studentPassword)).status).toBe(200);
    expect((await mutate(student,'post',`/api/courses/${course.id}/enroll`)).status).toBe(200);
    const unEnrolled=await mutate(outsider,'post',`/api/lessons/${normalLessonId}/complete`);expect(unEnrolled.status).toBe(403);
    const tokenA=await csrf(student),tokenB=await csrf(secondDevice);
    const results=await Promise.all([student.post(`/api/lessons/${normalLessonId}/complete`).set('X-CSRF-Token',tokenA),secondDevice.post(`/api/lessons/${normalLessonId}/complete`).set('X-CSRF-Token',tokenB)]);
    expect(results.map(r=>r.status)).toEqual([200,200]);
    const rows=await pool.query('SELECT count(*)::int AS count FROM lesson_progress WHERE user_id=$1 AND lesson_id=$2',[studentId,normalLessonId]);expect(rows.rows[0].count).toBe(1);
    expect((await mutate(student,'put',`/api/lessons/${normalLessonId}/note`,{text:'Инкапсуляция: правило состояния объекта.'})).status).toBe(200);
    const shared=(await secondDevice.get('/api/auth/me').expect(200)).body.user as User;expect(shared.enrolledCourses).toContain(course.id);expect(shared.completedLessons).toContain(normalLessonId);expect(shared.notes[normalLessonId]).toContain('Инкапсуляция');expect(Object.values(shared.activity).reduce((a,b)=>a+b,0)).toBe(1);
    const isolated=(await outsider.get('/api/auth/me').expect(200)).body.user as User;expect(isolated.notes).toEqual({});expect(isolated.completedLessons).toEqual([]);expect(isolated.enrolledCourses).toEqual([]);
    expect((await mutate(outsider,'put',`/api/lessons/${normalLessonId}/note`,{text:'Чужая запись'})).status).toBe(403);
  });

  it('hides quiz keys and grades attempts on the server with best score persistence',async()=>{
    for(const client of [request(app),student]){const catalog=await client.get('/api/courses').expect(200);for(const c of catalog.body.courses)for(const m of c.modules)for(const l of m.lessons)for(const q of l.quiz??[]){expect(q).not.toHaveProperty('correctAnswer');expect(q).not.toHaveProperty('explanation');}}
    expect((await mutate(student,'post',`/api/lessons/${quizLessonId}/complete`)).status).toBe(409);
    const answers=await correctAnswers(quizLessonId),wrong=answers.map(a=>a===0?1:0);
    const forged=await mutate(student,'post',`/api/lessons/${quizLessonId}/quiz/submit`,{answers:wrong,score:100,passed:true});expect(forged.status).toBe(200);expect(forged.body.score).toBe(0);expect(forged.body.passed).toBe(false);expect(forged.body.user.completedLessons).not.toContain(quizLessonId);
    const question=(await pool.query('SELECT id,correct_answer FROM quiz_questions WHERE lesson_id=$1 ORDER BY position,id LIMIT 1',[quizLessonId])).rows[0];
    const feedback=await mutate(student,'post',`/api/lessons/${quizLessonId}/quiz/check`,{questionId:question.id,answer:question.correct_answer});expect(feedback.status).toBe(200);expect(feedback.body.correct).toBe(true);
    const passed=await mutate(student,'post',`/api/lessons/${quizLessonId}/quiz/submit`,{answers});expect(passed.status).toBe(200);expect(passed.body.score).toBe(100);expect(passed.body.passed).toBe(true);expect(passed.body.user.completedLessons).toContain(quizLessonId);
    const retried=await mutate(student,'post',`/api/lessons/${quizLessonId}/quiz/submit`,{answers:wrong});expect(retried.body.user.quizScores[quizLessonId]).toBe(100);expect(retried.body.user.completedLessons).toContain(quizLessonId);
    expect((await pool.query('SELECT count(*)::int AS count FROM quiz_attempts WHERE user_id=$1 AND lesson_id=$2',[studentId,quizLessonId])).rows[0].count).toBe(3);
  });

  it('enforces instructor ownership, server-assigned authors and valid lesson data',async()=>{
    const created=await mutate(teacherA,'post','/api/courses',{title:'Advanced Programming · Тест',description:'Проверка прав автора в общей базе данных',category:'Программирование',level:'Продвинутый уровень',authorId:teacherBId,modules:[]});expect(created.status).toBe(201);expect(created.body.course.authorId).toBe(teacherAId);ownCourseId=created.body.course.id;
    expect((await mutate(teacherB,'patch',`/api/courses/${ownCourseId}`,{title:'Чужое изменение'})).status).toBe(403);
    expect((await mutate(teacherB,'delete',`/api/courses/${ownCourseId}`)).status).toBe(403);
    expect((await mutate(teacherB,'post',`/api/courses/${ownCourseId}/modules`,{title:'Чужой модуль'})).status).toBe(403);
    const added=await mutate(teacherA,'post',`/api/courses/${ownCourseId}/modules`,{title:'Основной модуль'});expect(added.status).toBe(201);const moduleId=added.body.course.modules[0].id;
    const malformed=await mutate(teacherA,'post',`/api/courses/${ownCourseId}/modules/${moduleId}/lessons`,{title:'Плохое видео',type:'video',duration:10,videoUrl:'not a URL'});expect(malformed.status).toBe(400);
    const valid=await mutate(teacherA,'post',`/api/courses/${ownCourseId}/modules/${moduleId}/lessons`,{title:'Понятие коллекции',type:'text',duration:10,contentText:'# Коллекции\nМатериал занятия.'});expect(valid.status).toBe(201);
    const publish=await mutate(teacherA,'patch',`/api/courses/${ownCourseId}`,{status:'published'});expect(publish.status).toBe(200);
    expect((await mutate(teacherA,'patch',`/api/courses/${ownCourseId}`,{authorId:teacherBId})).status).toBe(403);
    expect((await mutate(admin,'patch',`/api/courses/${ownCourseId}`,{authorId:teacherBId})).status).toBe(403);
    expect((await mutate(teacherA,'delete',`/api/courses/${ownCourseId}`)).status).toBe(204);
    expect((await teacherA.get(`/api/courses/${ownCourseId}`).expect(200)).body.course.status).toBe('archived');await student.get(`/api/courses/${ownCourseId}`).expect(404);
  });

  it('admin controls roles, block state and passwords, revoking prior sessions',async()=>{
    const original=freshPassword(),replacement=freshPassword();const managedId=(await createUser({name:'Мұрат Басқару',email:'managed@lumina.test',password:original,role:'student'})).id;
    const managed=request.agent(app);expect((await login(managed,'managed@lumina.test',original)).status).toBe(200);
    const promoted=await mutate(staff,'patch',`/api/admin/users/${managedId}`,{role:'teacher',name:'Мұрат Оқытушы'});expect(promoted.status).toBe(200);expect(promoted.body.user.role).toBe('teacher');expect((await managed.get('/api/auth/me').expect(200)).body.user).toBeNull();
    expect((await login(managed,'managed@lumina.test',original)).status).toBe(200);
    expect((await mutate(staff,'patch',`/api/admin/users/${managedId}`,{disabled:true})).status).toBe(200);expect((await managed.get('/api/auth/me').expect(200)).body.user).toBeNull();expect((await login(managed,'managed@lumina.test',original)).status).toBe(401);
    expect((await mutate(staff,'patch',`/api/admin/users/${managedId}`,{disabled:false})).status).toBe(200);expect((await login(managed,'managed@lumina.test',original)).status).toBe(200);
    expect((await mutate(staff,'post',`/api/admin/users/${managedId}/reset-password`,{password:replacement})).status).toBe(204);expect((await managed.get('/api/auth/me').expect(200)).body.user).toBeNull();expect((await login(managed,'managed@lumina.test',original)).status).toBe(401);expect((await login(managed,'managed@lumina.test',replacement)).status).toBe(200);
    expect((await mutate(staff,'patch',`/api/admin/users/${adminId}`,{disabled:true})).status).toBe(403);expect((await mutate(staff,'patch',`/api/admin/users/${adminId}`,{role:'teacher'})).status).toBe(403);expect((await mutate(staff,'post',`/api/admin/users/${adminId}/reset-password`,{password:freshPassword()})).status).toBe(403);
    expect((await mutate(staff,'patch',`/api/admin/users/${managedId}`,{password_hash:'injected',role:'admin'})).status).toBe(400);
    const overview=await staff.get('/api/admin/overview').expect(200);expect(overview.body.stats.users).toBeGreaterThan(5);expect((await staff.get('/api/admin/learning').expect(200)).body.enrollments.some((e:{studentId:string})=>e.studentId===studentId)).toBe(true);expect((await staff.get('/api/admin/audit').expect(200)).body.events.length).toBeGreaterThan(0);
  });

  it('issues an escaped SVG certificate only after complete text and passed quiz',async()=>{
    const created=await mutate(teacherA,'post','/api/courses',{title:'OOP & <Практика>',description:'Короткая дисциплина для проверки сертификата',category:'Программирование',level:'Базовый уровень',status:'published',modules:[{title:'Итоговый модуль',lessons:[{title:'Лекция',type:'text',duration:10,contentText:'Материал лекции'},{title:'Контроль',type:'quiz',duration:5,quiz:[{question:'Какой тип?',options:['Класс','Число'],correctAnswer:0,explanation:'Класс описывает объекты.'}]}]}]});expect(created.status).toBe(201);const certCourse=created.body.course as Course;
    expect((await mutate(student,'post',`/api/courses/${certCourse.id}/enroll`)).status).toBe(200);await student.get(`/api/certificates/${certCourse.id}/download`).expect(409);
    const [text,quiz]=certCourse.modules[0].lessons;expect((await mutate(student,'post',`/api/lessons/${text.id}/complete`)).status).toBe(200);await student.get(`/api/certificates/${certCourse.id}/download`).expect(409);
    expect((await mutate(student,'post',`/api/lessons/${quiz.id}/quiz/submit`,{answers:[0]})).body.passed).toBe(true);
    const before=(await pool.query('SELECT id FROM certificates WHERE user_id=$1 AND course_id=$2',[studentId,certCourse.id])).rows[0].id;
    const download=await student.get(`/api/certificates/${certCourse.id}/download`).expect(200);expect(download.headers['content-type']).toContain('image/svg+xml');expect(download.headers['content-disposition']).toContain('attachment');const svg=Buffer.isBuffer(download.body)?download.body.toString('utf8'):download.text;expect(svg).toContain('OOP &amp; &lt;Практика&gt;');expect(svg).toContain(before);
    await student.get(`/api/certificates/${certCourse.id}/download`).expect(200);expect((await pool.query('SELECT id FROM certificates WHERE user_id=$1 AND course_id=$2',[studentId,certCourse.id])).rows).toEqual([{id:before}]);await outsider.get(`/api/certificates/${certCourse.id}/download`).expect(404);
  });

  it('rejects a 69.56% quiz result instead of rounding it into a pass',async()=>{
    const questions=Array.from({length:23},(_,i)=>({question:`Вопрос ${i+1}`,options:['Да','Нет'],correctAnswer:0}));
    const created=await mutate(teacherA,'post','/api/courses',{title:'Порог прохождения',description:'Регрессия проверки порога тестирования',category:'Тестирование',level:'Базовый уровень',status:'published',modules:[{title:'Контроль',lessons:[{title:'Тест из 23 вопросов',type:'quiz',duration:15,quiz:questions}]}]});expect(created.status).toBe(201);const c=created.body.course as Course,l=c.modules[0].lessons[0];
    expect((await mutate(student,'post',`/api/courses/${c.id}/enroll`)).status).toBe(200);const result=await mutate(student,'post',`/api/lessons/${l.id}/quiz/submit`,{answers:questions.map((_,i)=>i<16?0:1)});expect(result.status).toBe(200);expect(result.body.score).toBe(69);expect(result.body.passed).toBe(false);expect((await mutate(student,'post',`/api/lessons/${l.id}/complete`)).status).toBe(409);
  });

  it('preserves DB data through a new app instance and an independent login',async()=>{
    const restarted=request.agent(createApp(pool,options));expect((await login(restarted,'student@lumina.test',studentPassword)).status).toBe(200);const user=(await restarted.get('/api/auth/me').expect(200)).body.user as User;expect(user.completedLessons).toContain(normalLessonId);expect(user.quizScores[quizLessonId]).toBe(100);expect(user.notes[normalLessonId]).toContain('Инкапсуляция');
    const sessions=(await pool.query('SELECT token_hash FROM sessions WHERE user_id=$1',[studentId])).rows;expect(sessions.length).toBeGreaterThanOrEqual(3);expect(sessions.every(s=>/^[a-f0-9]{64}$/.test(s.token_hash))).toBe(true);
  });

  it('own password change revokes every device and validates the current password',async()=>{
    const changed=freshPassword();expect((await mutate(student,'post','/api/auth/password',{currentPassword:'wrong-password',newPassword:changed})).status).toBe(400);
    expect((await mutate(student,'post','/api/auth/password',{currentPassword:studentPassword,newPassword:changed})).status).toBe(204);
    expect((await student.get('/api/auth/me').expect(200)).body.user).toBeNull();expect((await secondDevice.get('/api/auth/me').expect(200)).body.user).toBeNull();expect((await login(secondDevice,'student@lumina.test',studentPassword)).status).toBe(401);expect((await login(secondDevice,'student@lumina.test',changed)).status).toBe(200);
    expect((await pool.query('SELECT count(*)::int AS count FROM sessions WHERE user_id=$1',[studentId])).rows[0].count).toBe(1);
  });

  it('does not accept expired PostgreSQL sessions',async()=>{
    await pool.query("UPDATE sessions SET expires_at=now()-interval '1 second' WHERE user_id=$1",[studentId]);expect((await secondDevice.get('/api/auth/me').expect(200)).body.user).toBeNull();
    const value=await csrf(secondDevice);const response=await secondDevice.post(`/api/courses/${course.id}/enroll`).set('X-CSRF-Token',value);expect(response.status).toBe(401);
  });

  it('repeated migration and seed preserve edited accounts and course metadata',async()=>{
    const updatedProfile=await mutate(admin,'patch','/api/auth/profile',{name:'Жаңартылған әкім',email:'renamed.admin@lumina.test'});expect(updatedProfile.status).toBe(200);expect(updatedProfile.body.user.avatar).toBe('ЖӘ');
    expect((await mutate(teacherA,'patch',`/api/courses/${ownCourseId}`,{title:'OOP · Обновлено преподавателем'})).status).toBe(200);
    const before=(await pool.query('SELECT count(*)::int AS count FROM courses')).rows[0].count;await migrate(pool);await migrate(pool);await seed(pool);
    const after=(await pool.query('SELECT count(*)::int AS count FROM courses')).rows[0].count;expect(after).toBe(before);expect((await pool.query('SELECT title FROM courses WHERE id=$1',[ownCourseId])).rows[0].title).toBe('OOP · Обновлено преподавателем');
    expect((await login(request.agent(app),'renamed.admin@lumina.test',adminPassword)).status).toBe(200);expect((await pool.query('SELECT name,email FROM users WHERE id=$1',[adminId])).rows[0]).toEqual({name:'Жаңартылған әкім',email:'renamed.admin@lumina.test'});
    expect((await pool.query('SELECT count(*)::int AS count FROM schema_migrations WHERE version=1')).rows[0].count).toBe(1);
  },30000);
  it('serves rewritten Vercel API requests with HTTPS origin and secure cookies behind its proxy',async()=>{
    const cloudApp=createApp(pool,{...options,cookieSecure:true,trustProxy:true});
    const spy=vi.spyOn(serverlessRuntime,'getServerlessApp').mockReturnValue(cloudApp);
    try {
      const initial=await request(handler).get('/api?__lumina_path=auth%2Fcsrf').set('Host','lumina.example').set('X-Forwarded-Proto','https').set('Origin','https://lumina.example').expect(200);
      expect(String(initial.headers['set-cookie'])).toContain('Secure');
      const cookie=String(initial.headers['set-cookie'][0]).split(';')[0];
      const registered=await request(handler).post('/api?__lumina_path=auth%2Fregister').set('Host','lumina.example').set('X-Forwarded-Proto','https').set('Origin','https://lumina.example').set('Cookie',cookie).set('X-CSRF-Token',initial.body.csrfToken).send({name:'Неон Студент',email:'cloud.student@lumina.test',password:freshPassword()}).expect(201);
      expect(registered.body.user.role).toBe('student');
      await request(handler).get('/api?__lumina_path=does-not-exist').expect(404).expect('Content-Type',/json/);
      await request(handler).get('/api/health').expect(200);
      await request(handler).get('/api?__lumina_path=..%2Fadmin').expect(400);
    } finally { spy.mockRestore(); }
  });
  it('shares auth throttling between two independent function instances',async()=>{
    await pool.query('DELETE FROM rate_limits');
    const limitedA=createApp(pool,{...options,rateLimit:true,sharedRateLimit:true});
    const limitedB=createApp(pool,{...options,rateLimit:true,sharedRateLimit:true});
    const initial=await request(limitedA).get('/api/auth/csrf').expect(200);
    const cookie=String(initial.headers['set-cookie'][0]).split(';')[0];
    for(let i=0;i<25;i++)await request(limitedA).post('/api/auth/login').set('Cookie',cookie).set('X-CSRF-Token',initial.body.csrfToken).send({}).expect(400);
    await request(limitedB).post('/api/auth/login').set('Cookie',cookie).set('X-CSRF-Token',initial.body.csrfToken).send({}).expect(429);
    const counters=(await pool.query("SELECT key_hash,hits FROM rate_limits WHERE namespace='auth'")).rows;
    expect(counters).toHaveLength(1);expect(counters[0].hits).toBe(26);expect(counters[0].key_hash).toMatch(/^[a-f0-9]{64}$/);
  });
  it('atomically counts concurrent requests and resets expired rate limits in PostgreSQL',async()=>{
    const prefix='concurrent-test';const first=new PostgresRateLimitStore(pool,prefix),second=new PostgresRateLimitStore(pool,prefix);
    const results=await Promise.all(Array.from({length:16},(_,i)=>(i%2?first:second).increment('client')));
    expect(results.map(r=>r.totalHits).sort((a,b)=>a-b)).toEqual(Array.from({length:16},(_,i)=>i+1));
    await pool.query('UPDATE rate_limits SET reset_at=now()-interval \'1 second\' WHERE namespace=$1',[prefix]);
    expect((await first.increment('client')).totalHits).toBe(1);
  });
  it('only lets authenticated maintenance remove expired sessions and counters',async()=>{
    const prior=process.env.CRON_SECRET;process.env.CRON_SECRET=freshPassword();
    try {
      await request(app).get('/api/internal/cleanup').expect(401);
      await request(app).get('/api/internal/cleanup').set('Authorization','Bearer wrong').expect(401);
      await pool.query("INSERT INTO rate_limits(namespace,key_hash,hits,reset_at) VALUES('cleanup-test','expired',1,now()-interval '1 day')");
      const before=(await pool.query('SELECT count(*)::int AS n FROM lesson_progress')).rows[0].n;
      const result=await request(app).get('/api/internal/cleanup').set('Authorization',`Bearer ${process.env.CRON_SECRET}`).expect(200);
      expect(result.body.ok).toBe(true);expect(result.body.removed.rateLimits).toBeGreaterThanOrEqual(1);
      expect((await pool.query('SELECT count(*)::int AS n FROM lesson_progress')).rows[0].n).toBe(before);
    } finally {if(prior===undefined)delete process.env.CRON_SECRET;else process.env.CRON_SECRET=prior;}
  });
  it('restricts regular admins to account management, protecting all administrative accounts',async()=>{
    const regular=request.agent(app),regularPassword=freshPassword();
    const regularId=(await createUser({name:'Обычный админ',email:'regular.admin@lumina.test',password:regularPassword,role:'admin'})).id;
    const peerId=(await createUser({name:'Другой админ',email:'peer.admin@lumina.test',password:freshPassword(),role:'admin'})).id;
    expect((await login(regular,'regular.admin@lumina.test',regularPassword)).status).toBe(200);
    await regular.get('/api/admin/users').expect(200);
    expect((await mutate(regular,'post','/api/admin/users',{name:'Запрещённый админ',email:'forbidden.admin@lumina.test',password:freshPassword(),role:'admin'})).status).toBe(403);
    expect((await mutate(regular,'post','/api/admin/users',{name:'Второй владелец',email:'forbidden.owner@lumina.test',password:freshPassword(),role:'superadmin'})).status).toBe(400);
    const before=(await pool.query('SELECT id,name,email,role,disabled,password_hash FROM users WHERE id=ANY($1::text[]) ORDER BY id',[[adminId,peerId]])).rows;
    for(const id of [adminId,peerId]) {
      for(const body of [{name:'Подмена имени'},{email:'takeover@lumina.test'},{role:'student'},{disabled:true}]) {
        expect((await mutate(regular,'patch',`/api/admin/users/${id}`,body)).status).toBe(403);
      }
      expect((await mutate(regular,'post',`/api/admin/users/${id}/reset-password`,{password:freshPassword()})).status).toBe(403);
    }
    expect((await pool.query('SELECT id,name,email,role,disabled,password_hash FROM users WHERE id=ANY($1::text[]) ORDER BY id',[[adminId,peerId]])).rows).toEqual(before);
    const managed=await mutate(regular,'post','/api/admin/users',{name:'Студент администратора',email:'regular.managed@lumina.test',password:freshPassword(),role:'student'});
    expect(managed.status).toBe(201);const managedId=managed.body.user.id;
    expect((await mutate(regular,'patch',`/api/admin/users/${managedId}`,{role:'teacher'})).status).toBe(200);
    expect((await mutate(regular,'patch',`/api/admin/users/${managedId}`,{role:'admin'})).status).toBe(403);
    expect((await mutate(regular,'post',`/api/admin/users/${managedId}/reset-password`,{password:freshPassword()})).status).toBe(204);
    expect((await mutate(regular,'patch',`/api/admin/users/${managedId}`,{disabled:true})).status).toBe(200);
    expect((await mutate(regular,'patch',`/api/admin/users/${managedId}`,{disabled:false})).status).toBe(200);
    expect((await mutate(regular,'patch','/api/courses/oop',{title:'OOP · Управление обычного админа'})).status).toBe(403);
    const createdCourse=await mutate(regular,'post','/api/courses',{title:'Дисциплина администратора',description:'Обычный администратор управляет учебными программами',category:'Программирование',level:'Базовый уровень'});
    expect(createdCourse.status).toBe(403);
    expect((await mutate(regular,'delete','/api/courses/oop')).status).toBe(403);
    expect((await mutate(admin,'patch',`/api/admin/users/${regularId}`,{role:'teacher'})).status).toBe(200);
    expect((await regular.get('/api/auth/me').expect(200)).body.user).toBeNull();
    await regular.get('/api/admin/users').expect(401);
  });

  it('lets only the owner grant and revoke admins, revoking sessions on each role change',async()=>{
    expect((await admin.get('/api/auth/me').expect(200)).body.user.role).toBe('superadmin');
    const password=freshPassword(),candidate=request.agent(app);
    const id=(await createUser({name:'Назначаемый админ',email:'candidate.admin@lumina.test',password,role:'teacher'})).id;
    expect((await login(candidate,'candidate.admin@lumina.test',password)).status).toBe(200);
    expect((await mutate(admin,'patch',`/api/admin/users/${id}`,{role:'admin'})).status).toBe(200);
    expect((await candidate.get('/api/auth/me').expect(200)).body.user).toBeNull();
    expect((await login(candidate,'candidate.admin@lumina.test',password)).body.user.role).toBe('admin');
    await candidate.get('/api/admin/overview').expect(200);
    expect((await mutate(admin,'patch',`/api/admin/users/${id}`,{role:'student'})).status).toBe(200);
    expect((await candidate.get('/api/auth/me').expect(200)).body.user).toBeNull();
    expect((await login(candidate,'candidate.admin@lumina.test',password)).body.user.role).toBe('student');
    await candidate.get('/api/admin/overview').expect(403);
    expect((await mutate(admin,'patch',`/api/admin/users/${adminId}`,{role:'admin'})).status).toBe(409);
    expect((await mutate(admin,'patch',`/api/admin/users/${adminId}`,{disabled:true})).status).toBe(409);
    expect((await mutate(admin,'patch',`/api/admin/users/${id}`,{role:'superadmin'})).status).toBe(400);
    const events=(await staff.get('/api/admin/audit').expect(200)).body.events;
    expect(events.some((event:{action:string;targetId:string})=>event.action==='admin.role.grant'&&event.targetId===id)).toBe(true);
    expect(events.some((event:{action:string;targetId:string})=>event.action==='admin.role.revoke'&&event.targetId===id)).toBe(true);
  });

  it('limits the owner to managing roles and block status and denies both administrator roles teaching privileges',async()=>{
    for(const path of ['overview','learning','audit']) await admin.get(`/api/admin/${path}`).expect(403);
    expect((await mutate(admin,'post','/api/admin/users',{})).status).toBe(403);
    expect((await mutate(admin,'patch',`/api/admin/users/${teacherBId}`,{name:'Изменение имени'})).status).toBe(403);
    expect((await mutate(admin,'post',`/api/admin/users/${teacherBId}/reset-password`,{password:freshPassword()})).status).toBe(403);
    for(const who of [admin,staff]){
      await who.get('/api/teacher/overview').expect(403);
      await who.get('/api/media/capabilities').expect(403);
      await who.get(`/api/courses/${ownCourseId}`).expect(404);
      expect((await mutate(who,'post','/api/courses',{})).status).toBe(403);
      expect((await mutate(who,'post','/api/lessons/any/summary/start',{})).status).toBe(403);
    }
    for(const disabled of [true,false]){
      expect((await mutate(admin,'patch',`/api/admin/users/${teacherBId}`,{disabled})).body.user.disabled).toBe(disabled);
    }
  });
  it('rechecks a stale administrative identity under the role-change lock',async()=>{
    const id=(await createUser({name:'Отозванный админ',email:'stale.admin@lumina.test',password:freshPassword(),role:'admin'})).id;
    const lock=await pool.connect();
    let pending:Promise<unknown>|undefined;
    try {
      await lock.query('BEGIN');await lock.query('SELECT pg_advisory_xact_lock(84532672)');
      pending=createManagedUser(pool,{id,role:'admin'},{name:'Запрещённый аккаунт',email:'stale.created@lumina.test',password:freshPassword(),role:'student'}).catch(error=>error);
      await lock.query("UPDATE users SET role='teacher' WHERE id=$1",[id]);
      await lock.query('COMMIT');
      const result=await pending as {status:number};expect(result.status).toBe(403);
      expect((await pool.query("SELECT id FROM users WHERE email='stale.created@lumina.test'")).rows).toHaveLength(0);
    } finally {await lock.query('ROLLBACK');lock.release();await pending;}
  });

  it('upgrades the original owner once without changing passwords, accounts or learning progress',async()=>{
    const schemaName='lumina_owner_upgrade';await pool.query(`CREATE SCHEMA ${schemaName}`);
    const legacy=new pg.Pool({connectionString,options:`-c search_path=${schemaName}`});
    const prior=process.env.COURSE_SEED;process.env.COURSE_SEED='false';
    try {
      await legacy.query(legacySchema);
      const hash=(await pool.query('SELECT password_hash FROM users WHERE id=$1',[adminId])).rows[0].password_hash;
      await legacy.query("INSERT INTO users(id,name,email,password_hash,role) VALUES('older-admin','Другой админ','older@lumina.test',$1,'admin'),('bootstrap-admin','Имя владельца','owner.renamed@lumina.test',$1,'admin'),('learner','Студент','learner@lumina.test',$1,'student')",[hash]);
      await legacy.query("INSERT INTO courses(id,title,description,category,author_id) VALUES('saved','Сохранённая дисциплина','Материал','IT','bootstrap-admin'); INSERT INTO modules(id,course_id,title,position) VALUES('m','saved','Модуль',0); INSERT INTO lessons(id,module_id,title,duration,type,position) VALUES('l','m','Лекция',10,'text',0); INSERT INTO lesson_progress(user_id,lesson_id) VALUES('learner','l')");
      await migrate(legacy);await seed(legacy);await migrate(legacy);await seed(legacy);
      expect((await legacy.query("SELECT id,name,email,role,password_hash FROM users WHERE role='superadmin'")).rows).toEqual([{id:'bootstrap-admin',name:'Имя владельца',email:'owner.renamed@lumina.test',role:'superadmin',password_hash:hash}]);
      expect((await legacy.query("SELECT role FROM users WHERE id='older-admin'")).rows[0].role).toBe('admin');
      expect((await legacy.query('SELECT count(*)::int AS n FROM lesson_progress')).rows[0].n).toBe(1);
      expect((await legacy.query('SELECT count(*)::int AS n FROM users')).rows[0].n).toBe(3);
      await expect(legacy.query("UPDATE users SET role='superadmin' WHERE id='older-admin'")).rejects.toMatchObject({code:'23505'});
    } finally {process.env.COURSE_SEED=prior;await legacy.end();await pool.query(`DROP SCHEMA ${schemaName} CASCADE`);}
  });

  it('copies accounts, course relations and JSON progress into an empty database schema atomically',async()=>{
    const schemaName='lumina_import_test';
    await pool.query(`CREATE SCHEMA ${schemaName}`);
    const target=new pg.Pool({connectionString,options:`-c search_path=${schemaName}`});
    try {
      const counts=await copyDatabase(pool,target);
      expect(counts.users).toBeGreaterThan(0);expect(counts.lesson_progress).toBeGreaterThan(0);
      expect((await target.query('SELECT password_hash FROM users WHERE id=$1',[adminId])).rows[0]).toEqual((await pool.query('SELECT password_hash FROM users WHERE id=$1',[adminId])).rows[0]);
      expect((await target.query('SELECT options FROM quiz_questions ORDER BY id LIMIT 1')).rows[0]).toEqual((await pool.query('SELECT options FROM quiz_questions ORDER BY id LIMIT 1')).rows[0]);
      expect((await target.query('SELECT count(*)::int AS n FROM sessions')).rows[0].n).toBe(0);
      expect((await target.query('SELECT count(*)::int AS n FROM rate_limits')).rows[0].n).toBe(0);
      await expect(copyDatabase(pool,target)).rejects.toThrow('пустой');
    } finally { await target.end();await pool.query(`DROP SCHEMA ${schemaName} CASCADE`); }
  });
  it('rolls back the entire target schema when an import source is incomplete',async()=>{
    const sourceSchema='lumina_incomplete_source',targetSchema='lumina_incomplete_target';
    await pool.query(`CREATE SCHEMA ${sourceSchema}; CREATE SCHEMA ${targetSchema}`);
    await pool.query(`CREATE TABLE ${sourceSchema}.users (LIKE public.users INCLUDING ALL); INSERT INTO ${sourceSchema}.users SELECT * FROM public.users`);
    const source=new pg.Pool({connectionString,options:`-c search_path=${sourceSchema}`});
    const target=new pg.Pool({connectionString,options:`-c search_path=${targetSchema}`});
    try {
      await expect(copyDatabase(source,target)).rejects.toThrow();
      expect((await target.query('SELECT tablename FROM pg_tables WHERE schemaname=current_schema()')).rows).toHaveLength(0);
    } finally {await Promise.all([source.end(),target.end()]);await pool.query(`DROP SCHEMA ${sourceSchema} CASCADE; DROP SCHEMA ${targetSchema} CASCADE`);}
  });
});
