import { head, del } from '@vercel/blob';
import { generateClientTokenFromReadWriteToken } from '@vercel/blob/client';
import { safeBlobUrl } from './media-config.js';

export interface StoredVideo { url: string; pathname: string; size: number; contentType: string }
export interface VideoStorage {
  token(pathname: string, contentType: string, size: number): Promise<string>;
  head(pathname: string): Promise<StoredVideo>;
  remove(url: string): Promise<void>;
}
export const blobStorage: VideoStorage = {
  token: (pathname, contentType, size) => generateClientTokenFromReadWriteToken({ pathname,
    allowedContentTypes: [contentType], maximumSizeInBytes: size, addRandomSuffix: false,
    allowOverwrite: false, validUntil: Date.now() + 60 * 60 * 1000 }),
  head: async pathname => {
    const metadata = await head(pathname);
    return { url: safeBlobUrl(metadata.url, pathname), pathname: metadata.pathname, size: metadata.size, contentType: metadata.contentType };
  },
  remove: async url => { await del(safeBlobUrl(url)); },
};
