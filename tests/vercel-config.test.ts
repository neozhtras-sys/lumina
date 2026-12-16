import { readFileSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { describe, expect, it } from 'vitest';
import { getTransformedRoutes, convertRewrites } from '@vercel/routing-utils';
import { poolConfig } from '../server/db.js';
import { neonConnections } from '../server/cloud-config.js';
import { restoreApiPath } from '../server/vercel-request.js';

const pooled='postgresql://role:secret@ep-demo-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
const direct=pooled.replace('-pooler.','.');
describe('Vercel and Neon configuration',()=>{
  it('keeps verified TLS when Neon URL includes sslmode, and bounds concurrency',()=>{
    const result=poolConfig(pooled,{VERCEL:'1',DB_SSL:'false'});
    expect(result.ssl).toEqual({rejectUnauthorized:true});
    expect(new URL(result.connectionString!).searchParams.has('sslmode')).toBe(false);
    expect(result.enableChannelBinding).toBe(true);expect(result.max).toBe(5);expect(result.idleTimeoutMillis).toBe(5000);
    expect(()=>poolConfig(pooled,{DB_POOL_MAX:'1000'})).toThrow('DB_POOL_MAX');
  });
  it('preserves native PostgreSQL without TLS and rejects malformed URLs without echoing secrets',()=>{
    expect(poolConfig('postgresql://lumina:secret@127.0.0.1:55432/lumina',{}).ssl).toBeUndefined();
    expect(()=>poolConfig('password-secret',{})).toThrow('must be a PostgreSQL URL');
  });
  it('requires the same Neon branch/database for direct migrations and pooled runtime',()=>{
    expect(neonConnections(pooled,direct)).toEqual({pooled,direct});
    expect(()=>neonConnections(pooled,pooled)).toThrow('direct');
    expect(()=>neonConnections(pooled,direct.replace('ep-demo.','ep-other.'))).toThrow('одну ветку');
    expect(()=>neonConnections(pooled,direct.replace('/neondb','/other'))).toThrow('одну базу');
    expect(()=>neonConnections(pooled,'postgresql://role:secret@localhost/lumina')).toThrow('Neon Console');
  });
  it('Vercel accepts routing syntax, API wins over SPA, and assets bypass SPA',()=>{
    const config=JSON.parse(readFileSync('vercel.json','utf8'));
    expect(getTransformedRoutes(config).error).toBeNull();
    const routes=convertRewrites(config.rewrites);
    const destination=(path:string)=>routes.find(r=>'src' in r && new RegExp(r.src!).test(path));
    expect(destination('/api/auth/login')?.dest).toContain('/api?__lumina_path=');
    expect(destination('/api/unknown')?.dest).toContain('/api?__lumina_path=');
    expect(new URL(destination('/admin')!.dest!, 'https://example.test').pathname).toBe('/index.html');
    expect(new URL(destination('/course/oop')!.dest!, 'https://example.test').pathname).toBe('/index.html');
    expect(destination('/assets/index-abc.js')).toBeUndefined();
    expect(destination('/favicon.svg')).toBeUndefined();
    const policy=config.headers.find((entry:{source:string})=>entry.source==='/:path*').headers.find((entry:{key:string})=>entry.key==='Content-Security-Policy').value;
    expect(policy).toContain("media-src 'self' https: blob:");
    expect(policy).toContain('https://vercel.com');
    expect(config.functions['api/index.ts'].maxDuration).toBe(300);
  });
  it('restores rewritten API paths and query strings without touching original API URLs',()=>{
    const request={url:'/api?__lumina_path=lessons%2Flesson-1%2Fnote&filter=mine'} as IncomingMessage;
    restoreApiPath(request);expect(request.url).toBe('/api/lessons/lesson-1/note?filter=mine');
    const original={url:'/api/auth/me?__lumina_path=ignored'} as IncomingMessage;
    restoreApiPath(original);expect(original.url).toBe('/api/auth/me?__lumina_path=ignored');
    expect(()=>restoreApiPath({url:'/api?__lumina_path=..%2Fadmin'} as IncomingMessage)).toThrow('Invalid API path');
  });
});
