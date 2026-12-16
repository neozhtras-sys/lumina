import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { Database } from './db.js';
import { transaction } from './db.js';
import { audit, HttpError, type Identity } from './repository.js';
import { hashPassword } from './security.js';
import { canAssignRole, canManageAccount, isAdministrator } from '../src/lib/permissions.js';

type Manager = Exclude<Identity, null>;
type AssignableRole = 'student' | 'teacher' | 'admin';
type UserPatch = { name?: string; email?: string; role?: AssignableRole; disabled?: boolean };

async function lockManager(db: Database, id: string): Promise<Manager> {
  // Role grants, demotions, blocking and password resets share one lock. A request
  // already in flight must recheck privileges after any concurrent demotion.
  await db.query('SELECT pg_advisory_xact_lock(84532672)');
  const row = (await db.query('SELECT id,role FROM users WHERE id=$1 AND disabled=false FOR UPDATE', [id])).rows[0];
  if (!row || !isAdministrator(row.role)) throw new HttpError(403, 'Административный доступ отозван');
  return row;
}

async function lockTarget(db: Database, manager: Manager, id: string) {
  const target = (await db.query('SELECT id,role,disabled FROM users WHERE id=$1 FOR UPDATE', [id])).rows[0];
  if (!target) throw new HttpError(404, 'Пользователь не найден');
  if (manager.id === target.id) throw new HttpError(409, 'Свой аккаунт и пароль измените в настройках профиля');
  if (!canManageAccount(manager.role, target.role)) {
    throw new HttpError(403, target.role === 'superadmin'
      ? 'Аккаунт суперадминистратора защищён от изменений через админку'
      : 'Только суперадминистратор управляет административными аккаунтами');
  }
  return target;
}

function assertRole(manager: Manager, role: string) {
  if (!canAssignRole(manager.role, role)) throw new HttpError(403, 'Только суперадминистратор назначает администраторов');
}

export async function createManagedUser(pool: Pool, actor: Manager, input: { name: string; email: string; password: string; role: AssignableRole }) {
  assertRole(actor, input.role);
  const id = randomUUID();
  const hash = await hashPassword(input.password);
  await transaction(pool, async db => {
    const manager = await lockManager(db, actor.id);
    if (manager.role !== 'admin') throw new HttpError(403, 'Создавать аккаунты может администратор');
    assertRole(manager, input.role);
    await db.query('INSERT INTO users(id,name,email,password_hash,role) VALUES($1,$2,$3,$4,$5)', [id,input.name,input.email,hash,input.role]);
    await audit(db, manager.id, 'admin.user.create', id);
  });
  return id;
}

export async function updateManagedUser(pool: Pool, actor: Manager, id: string, input: UserPatch) {
  await transaction(pool, async db => {
    const manager = await lockManager(db, actor.id);
    const target = await lockTarget(db, manager, id);
    if (manager.role === 'superadmin' && (input.name !== undefined || input.email !== undefined)) {
      throw new HttpError(403, 'Владелец управляет ролью и блокировкой аккаунта');
    }
    if (input.role) assertRole(manager, input.role);
    const values: unknown[] = [];
    const fields: string[] = [];
    for (const key of ['name','email','role','disabled'] as const) {
      if (input[key] !== undefined) { values.push(input[key]); fields.push(`${key}=$${values.length}`); }
    }
    if (fields.length) { values.push(id); await db.query(`UPDATE users SET ${fields.join(',')} WHERE id=$${values.length}`,values); }
    if ((input.role && input.role !== target.role) || (input.disabled !== undefined && input.disabled !== target.disabled)) {
      await db.query('DELETE FROM sessions WHERE user_id=$1',[id]);
    }
    await audit(db,manager.id,'admin.user.update',id);
    if (input.role && input.role !== target.role && (input.role === 'admin' || target.role === 'admin')) {
      await audit(db,manager.id,input.role === 'admin' ? 'admin.role.grant' : 'admin.role.revoke',id);
    }
  });
}

export async function resetManagedPassword(pool: Pool, actor: Manager, id: string, password: string) {
  await transaction(pool, async db => {
    const manager = await lockManager(db, actor.id);
    if (manager.role !== 'admin') throw new HttpError(403, 'Сбрасывать пароли может администратор');
    await lockTarget(db,manager,id);
    const hash = await hashPassword(password);
    await db.query('UPDATE users SET password_hash=$1 WHERE id=$2',[hash,id]);
    await db.query('DELETE FROM sessions WHERE user_id=$1',[id]);
    await audit(db,manager.id,'admin.password.reset',id);
  });
}
