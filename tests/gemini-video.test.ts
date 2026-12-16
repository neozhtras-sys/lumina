import { afterEach, describe, expect, it, vi } from 'vitest';
import { geminiVideo, type AiVideoState } from '../server/gemini-video.js';
import { safeBlobUrl, youtubeUrl, AI_CHUNK_BYTES } from '../server/media-config.js';

const previousKey = process.env.GEMINI_API_KEY;
afterEach(() => { vi.unstubAllGlobals(); if (previousKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = previousKey; });
const state: AiVideoState = { id: 'job', status: 'uploading', language: 'ru', model: 'gemini-3.8-flash', source_url: 'https://demo.public.blob.vercel-storage.com/lectures/a.mp4', source_size: 10, source_type: 'video/mp4', source_duration: 2, upload_url: null, upload_offset: 0, file_name: null, file_uri: null };
const json = (body: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(body), { ...init, headers: { 'Content-Type': 'application/json', ...init.headers } });

describe('Gemini video transport and source boundaries', () => {
  it('rejects internal, lookalike and credential-bearing source URLs', () => {
    for (const value of ['http://127.0.0.1/video', 'https://demo.public.blob.vercel-storage.com.evil.test/a.mp4', 'https://user:pass@demo.public.blob.vercel-storage.com/a.mp4', 'https://demo.public.blob.vercel-storage.com:444/a.mp4']) expect(() => safeBlobUrl(value)).toThrow();
    expect(() => safeBlobUrl(state.source_url, 'lectures/other.mp4')).toThrow();
    expect(youtubeUrl('https://notyoutube.com/watch?v=abcdefghijk')).toBeNull();
    expect(youtubeUrl('https://youtu.be/abcdefghijk?t=30')).toBe('https://www.youtube.com/watch?v=abcdefghijk');
  });
  it('opens a server-side resumable upload without exposing the API key in a URL', async () => {
    process.env.GEMINI_API_KEY = 'test-secret';
    const fetcher = vi.fn(async () => new Response(null, { headers: { 'x-goog-upload-url': 'https://generativelanguage.googleapis.com/upload/v1beta/files?upload_id=private' } })); vi.stubGlobal('fetch', fetcher);
    const result = await geminiVideo.advance(state);
    expect(result.status).toBe('uploading'); expect(result.uploadUrl).toContain('upload_id=private');
    expect(fetcher.mock.calls[0][0]).not.toContain('test-secret');
    const args = fetcher.mock.calls[0] as unknown as [string, RequestInit]; expect((args[1].headers as Record<string, string>)['x-goog-api-key']).toBe('test-secret');
  });
  it('copies real video bytes with bounded range requests before finalizing the Gemini file', async () => {
    process.env.GEMINI_API_KEY = 'test-secret';
    const bytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(bytes, { status: 206, headers: { 'Content-Range': 'bytes 0-9/10' } }))
      .mockResolvedValueOnce(json({ file: { name: 'files/lecture', uri: 'https://generativelanguage.googleapis.com/v1beta/files/lecture', state: 'PROCESSING' } })); vi.stubGlobal('fetch', fetcher);
    const result = await geminiVideo.advance({ ...state, upload_url: 'https://generativelanguage.googleapis.com/upload/v1beta/files?upload_id=private' });
    expect(result).toMatchObject({ status: 'processing', uploadOffset: 10, fileName: 'files/lecture' });
    expect(fetcher.mock.calls[0][1].headers.Range).toBe('bytes=0-9');
    expect(fetcher.mock.calls[1][1].body).toEqual(bytes);
    expect(fetcher.mock.calls[1][1].headers['X-Goog-Upload-Command']).toBe('upload, finalize');
  });
  it('bounds intermediate chunks and refuses a storage response that ignores the Range header', async () => {
    process.env.GEMINI_API_KEY = 'test-secret'; const fetcher = vi.fn(async () => new Response('wrong', { status: 200 })); vi.stubGlobal('fetch', fetcher);
    await expect(geminiVideo.advance({ ...state, source_size: 2 * AI_CHUNK_BYTES, upload_url: 'https://generativelanguage.googleapis.com/upload/v1beta/files' })).rejects.toThrow('requested range');
    const args = fetcher.mock.calls[0] as unknown as [string, RequestInit]; expect((args[1].headers as Record<string, string>).Range).toBe(`bytes=0-${AI_CHUNK_BYTES - 1}`);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('passes the video itself to the model and validates structured notes and timestamps', async () => {
    process.env.GEMINI_API_KEY = 'test-secret';
    const markdown = '## Кратко\n\nЛекция объясняет наследование и переопределение методов на Java.';
    const fetcher = vi.fn(async () => json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ markdown, transcript: 'Сегодня поговорим о наследовании.', chapters: [{ seconds: 30, title: 'Пример' }, { seconds: 0, title: 'Введение' }, { seconds: 121, title: 'Ошибка времени' }] }) }] } }] })); vi.stubGlobal('fetch', fetcher);
    const result = await geminiVideo.advance({ ...state, status: 'generating', file_uri: 'https://generativelanguage.googleapis.com/v1beta/files/lecture' });
    expect(result.transcript).toBe('Сегодня поговорим о наследовании.'); expect(result.markdown).toBe(markdown); expect(result.chapters?.map(chapter => chapter.seconds)).toEqual([0, 30]);
    const args = fetcher.mock.calls[0] as unknown as [string, RequestInit]; const payload = JSON.parse(args[1].body as string);
    expect(payload.contents[0].parts[0].fileData).toEqual({ fileUri: 'https://generativelanguage.googleapis.com/v1beta/files/lecture', mimeType: 'video/mp4' });
    expect(payload.systemInstruction.parts[0].text).toContain('только факты, услышанные и увиденные');
    expect(payload.generationConfig.responseMimeType).toBe('application/json');
  });
  it('fails cleanly on provider limits and incomplete generated answers', async () => {
    process.env.GEMINI_API_KEY = 'test-secret';
    const fetcher = vi.fn().mockResolvedValueOnce(json({ error: 'do-not-leak-private-key' }, { status: 429 }))
      .mockResolvedValueOnce(json({ candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{' }] } }] })); vi.stubGlobal('fetch', fetcher);
    await expect(geminiVideo.advance(state)).rejects.toMatchObject({ status: 429 });
    await expect(geminiVideo.advance({ ...state, status: 'generating', file_uri: 'https://generativelanguage.googleapis.com/v1beta/files/lecture' })).rejects.toThrow('не завершил конспект');
  });
});
