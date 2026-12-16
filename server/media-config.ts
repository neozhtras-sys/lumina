export const MAX_VIDEO_BYTES = 500 * 1024 * 1024;
export const MAX_VIDEO_MINUTES = 120;
export const VIDEO_TYPES: Record<string, string> = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };
export const AI_CHUNK_BYTES = 8 * 1024 * 1024;
export function mediaCapabilities() {
  return { uploadEnabled: !!process.env.BLOB_READ_WRITE_TOKEN, aiEnabled: !!process.env.GEMINI_API_KEY,
    maxVideoBytes: MAX_VIDEO_BYTES, maxVideoMinutes: MAX_VIDEO_MINUTES };
}
export function youtubeUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    const id = url.hostname === 'youtu.be' ? url.pathname.slice(1) :
      ['youtube.com', 'www.youtube.com', 'www.youtube-nocookie.com'].includes(url.hostname) ?
        (url.pathname === '/watch' ? url.searchParams.get('v') : url.pathname.match(/^\/embed\/([\w-]+)$/)?.[1]) : null;
    return id && /^[\w-]{11}$/.test(id) ? `https://www.youtube.com/watch?v=${id}` : null;
  } catch { return null; }
}
export function safeBlobUrl(value: string, pathname?: string): string {
  const url = new URL(value);
  if (url.protocol !== 'https:' || !/^[a-z0-9-]+\.public\.blob\.vercel-storage\.com$/.test(url.hostname) || url.username || url.password || url.port || url.search || url.hash || (pathname && url.pathname !== `/${pathname}`)) throw new Error('Invalid video storage URL');
  return url.toString();
}
