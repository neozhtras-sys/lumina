import { cpSync, existsSync, mkdirSync } from 'node:fs';
if (existsSync('server/migrations')) { mkdirSync('build-server/server/migrations',{recursive:true});cpSync('server/migrations','build-server/server/migrations',{recursive:true}); }
