import { createPool } from './db.js';
import { createApp } from './app.js';

const pool=createPool();
const port=Number(process.env.PORT??3000);
if(!Number.isInteger(port)||port<1||port>65535)throw new Error('PORT must be 1–65535');
const host=process.env.HOST??'0.0.0.0';
await pool.query('SELECT 1');
const server=createApp(pool).listen(port,host,()=>console.log(`Lumina server listening on ${host}:${port}`));
const cleanup=setInterval(()=>{void pool.query('DELETE FROM sessions WHERE expires_at<now()').catch(()=>console.error('Session cleanup failed'));},60*60*1000);
cleanup.unref();
let stopping=false;
const shutdown=()=>{if(stopping)return;stopping=true;clearInterval(cleanup);server.close(()=>{void pool.end().then(()=>process.exit(0));});setTimeout(()=>process.exit(1),10000).unref();};
process.on('SIGTERM',shutdown);process.on('SIGINT',shutdown);
