import type { Pool, PoolClient, QueryResult } from 'pg';
import { transaction } from './db.js';
import { applyMigrations } from './migrate.js';

const tables=['users','courses','modules','video_assets','lessons','quiz_questions','enrollments','lesson_progress','quiz_attempts','notes','certificates','audit_events','video_summaries'] as const;
const quote=(name:string)=>`"${name.replaceAll('"','""')}"`;

export async function copyDatabase(source: Pool, target: Pool) {
  const origin=await source.connect();
  try {
    await origin.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    // Fail before target DDL for an invalid source; a source with users can never
    // also pass the target's empty-schema check, including through a host alias.
    await origin.query('SELECT 1 FROM users LIMIT 1');
    const counts=await transaction(target,async destination=>{
      await destination.query('SELECT pg_advisory_xact_lock(84532671)');
      const existing=await destination.query('SELECT tablename FROM pg_tables WHERE schemaname=current_schema()');
      if(existing.rowCount)throw new Error('Целевая база должна быть пустой. Используйте новую базу/ветку Neon до cloud:init.');
      await applyMigrations(destination);
      const result:Record<string,number>={};
      for(const table of tables){
        const snapshot=await origin.query(`SELECT * FROM ${quote(table)}`);
        await insertSnapshot(destination,table,snapshot);result[table]=snapshot.rowCount??0;
      }
      return result;
    });
    await origin.query('COMMIT');
    return counts;
  } catch(error) { await origin.query('ROLLBACK');throw error; }
  finally { origin.release(); }
}
async function insertSnapshot(destination:PoolClient, table:string, snapshot:QueryResult) {
  if(!snapshot.rows.length)return;
  const columns=snapshot.fields.map(field=>quote(field.name)).join(',');
  for(let offset=0;offset<snapshot.rows.length;offset+=100){
    const values:unknown[]=[];
    const placeholders=snapshot.rows.slice(offset,offset+100).map(row=>'('+snapshot.fields.map(field=>{
      const value=row[field.name];
      values.push(value!==null&&[114,3802].includes(field.dataTypeID)?JSON.stringify(value):value);
      return`$${values.length}`;
    }).join(',')+')').join(',');
    await destination.query(`INSERT INTO ${quote(table)}(${columns}) VALUES ${placeholders}`,values);
  }
}
