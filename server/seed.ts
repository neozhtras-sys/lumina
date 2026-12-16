import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import type { Pool } from 'pg';
import { createPool, transaction } from './db.js';
import { hashPassword } from './security.js';
import { insertLesson, audit } from './repository.js';
import { mockCourses } from '../src/data/mockCourses.js';
import { z } from 'zod';

export async function seed(pool: Pool): Promise<void> {
  const adminEmail = z.string().email().max(254).parse(process.env.ADMIN_EMAIL?.trim().toLowerCase());
  const adminName = z.string().trim().min(2).max(100).parse(process.env.ADMIN_NAME ?? 'Әкімші');
  const adminPassword = z.string().min(10).max(128).parse(process.env.ADMIN_PASSWORD);
  const adminHash = await hashPassword(adminPassword);
  // Демо-аккаунты: одна учётная запись на каждую назначаемую роль.
  // Пароль общий и публично известен, поэтому в продакшене задайте DEMO_ACCOUNTS=false.
  const demoEnabled = process.env.DEMO_ACCOUNTS !== 'false';
  const demoPassword = demoEnabled ? z.string().min(10).max(128).parse(process.env.DEMO_PASSWORD ?? 'LuminaDemo2026!') : '';
  const demoHash = demoEnabled ? await hashPassword(demoPassword) : '';
  const demoUsers = [
    { id: 'demo-student', name: 'Аружан Омар', email: 'student@demo.lumina', role: 'student' },
    { id: 'demo-teacher', name: 'Данияр Серік', email: 'teacher@demo.lumina', role: 'teacher' },
    { id: 'demo-admin', name: 'Айгүл Мұрат', email: 'admin@demo.lumina', role: 'admin' },
  ] as const;
  const teacherHashes = process.env.COURSE_SEED==='false' ? [] : await Promise.all(mockCourses.map(()=>hashPassword(randomBytes(48).toString('base64url'))));
  await transaction(pool, async db => {
    await db.query('SELECT pg_advisory_xact_lock(84532671)');
    await db.query('SELECT pg_advisory_xact_lock(84532672)');
    const existingOwner = (await db.query("SELECT id FROM users WHERE role='superadmin' LIMIT 1")).rows[0];
    if (!existingOwner) {
      // Pin ownership to the trusted bootstrap identity; never pick an arbitrary administrator.
      const bootstrap = (await db.query("SELECT id,role,disabled FROM users WHERE id='bootstrap-admin' FOR UPDATE")).rows[0];
      if (bootstrap) {
        if (bootstrap.role !== 'admin' || bootstrap.disabled) throw new Error('Bootstrap owner requires an active administrative account');
        await db.query("UPDATE users SET role='superadmin' WHERE id=$1",[bootstrap.id]);
        await db.query('DELETE FROM sessions WHERE user_id=$1',[bootstrap.id]);
        await audit(db,bootstrap.id,'admin.owner.bootstrap',bootstrap.id);
      } else {
        const exists = (await db.query('SELECT id FROM users WHERE email=$1',[adminEmail])).rows[0];
        if (exists) throw new Error('ADMIN_EMAIL already belongs to an account; explicit ownership setup is required');
        await db.query("INSERT INTO users(id,name,email,password_hash,role) VALUES($1,$2,$3,$4,'superadmin')",['bootstrap-admin',adminName,adminEmail,adminHash]);
        await audit(db,'bootstrap-admin','admin.owner.bootstrap','bootstrap-admin');
      }
    }
    if (demoEnabled) {
      for (const demo of demoUsers) {
        // Существующие аккаунты не перезаписываются: сменённый пароль остаётся прежним.
        await db.query('INSERT INTO users(id,name,email,password_hash,role) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',[demo.id,demo.name,demo.email,demoHash,demo.role]);
      }
    }
    if (process.env.COURSE_SEED==='false') return;
    for (const [courseIndex,course] of mockCourses.entries()) {
      const teacherId=`seed-teacher-${course.id}`;
      await db.query('INSERT INTO users(id,name,email,password_hash,role) VALUES($1,$2,$3,$4,\'teacher\') ON CONFLICT DO NOTHING',[teacherId,course.author,`${course.id}@faculty.lumina.local`,teacherHashes[courseIndex]]);
      const inserted=await db.query('INSERT INTO courses(id,title,description,category,author_id,author_role,thumbnail,level,featured,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,\'published\') ON CONFLICT DO NOTHING RETURNING id',[course.id,course.title,course.description,course.category,teacherId,course.authorRole,course.thumbnail,course.level,course.featured??false]);
      if (!inserted.rowCount) continue;
      for (const [i,module] of course.modules.entries()) {
        await db.query('INSERT INTO modules(id,course_id,title,position) VALUES($1,$2,$3,$4)',[module.id,course.id,module.title,i]);
        for (const [j,lesson] of module.lessons.entries()) await insertLesson(db,module.id,lesson,j);
      }
    }
    if (demoEnabled) {
      // Студенту сразу доступны две опубликованные дисциплины — есть что открыть после входа.
      await db.query("INSERT INTO enrollments(user_id,course_id) SELECT 'demo-student', id FROM courses WHERE status='published' ORDER BY id LIMIT 2 ON CONFLICT DO NOTHING");
    }
  });
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const pool=createPool();
  try {
    await seed(pool);
    console.log('Database seed complete; existing accounts and courses preserved');
    if (process.env.DEMO_ACCOUNTS !== 'false') {
      console.log('Demo accounts: student@demo.lumina, teacher@demo.lumina, admin@demo.lumina');
    }
  }
  catch { console.error('Seed failed; check ADMIN_EMAIL, ADMIN_NAME, ADMIN_PASSWORD (10–128 characters), migrations and database'); process.exitCode=1; }
  finally { await pool.end(); }
}
