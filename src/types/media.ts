export interface VideoAsset { id: string; name: string; size: number; contentType: string; durationSeconds: number; url: string }
export interface MediaCapabilities { uploadEnabled: boolean; aiEnabled: boolean; maxVideoBytes: number; maxVideoMinutes: number }
export interface VideoChapter { seconds: number; title: string }
export interface VideoSummary {
  id: string; lessonId: string; status: 'uploading' | 'processing' | 'generating' | 'ready' | 'failed';
  progress: number; language: 'ru' | 'kk'; markdown: string; transcript: string; chapters: VideoChapter[];
  error: string | null; published: boolean; model: string; updatedAt: string;
}
