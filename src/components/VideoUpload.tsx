import { useEffect, useRef, useState } from 'react';
import { Check, CloudUpload, FileVideo, Loader2, Trash2, X } from 'lucide-react';
import { put } from '@vercel/blob/client';
import { api } from '../lib/api';
import type { MediaCapabilities, VideoAsset } from '../types/media';
import '../video.css';

const mimeTypes: Record<string, string> = { mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime' };
function metadata(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), video = document.createElement('video');
    const cleanup = () => { clearTimeout(timer); video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url); };
    const timer = window.setTimeout(() => { cleanup(); reject(new Error('Не удалось прочитать длительность видео. Используйте MP4 H.264/AAC.')); }, 15000);
    video.preload = 'metadata';
    video.onloadedmetadata = () => { const seconds = video.duration; cleanup(); Number.isFinite(seconds) && seconds > 0 ? resolve(seconds) : reject(new Error('Не удалось определить длительность. Пересохраните запись в MP4.')); };
    video.onerror = () => { cleanup(); reject(new Error('Браузер не поддерживает этот файл. Используйте MP4 H.264/AAC.')); };
    video.src = url;
  });
}
export default function VideoUpload({ courseId, value, onChange, onBusy, onDuration }: {
  courseId: string; value: VideoAsset | null; onChange: (asset: VideoAsset | null) => void;
  onBusy: (busy: boolean) => void; onDuration: (minutes: number) => void;
}) {
  const [capabilities, setCapabilities] = useState<MediaCapabilities | null>(null);
  const [assets, setAssets] = useState<VideoAsset[]>([]);
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0); const [phase, setPhase] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null); const mounted = useRef(true);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; controller.current?.abort(); }; }, []);
  useEffect(() => {
    let active = true; setError(''); setAssets([]); setPending(null);
    void Promise.all([api<MediaCapabilities>('/media/capabilities'), api<{ assets: VideoAsset[] }>(`/media?courseId=${encodeURIComponent(courseId)}`)])
      .then(([config, result]) => { if (active) { setCapabilities(config); setAssets(result.assets); } })
      .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : 'Не удалось проверить хранилище.'); });
    return () => { active = false; };
  }, [courseId]);
  function loading(value: boolean) { if (mounted.current) { setBusy(value); onBusy(value); } }
  async function finish(id: string) {
    const { asset } = await api<{ asset: VideoAsset }>(`/media/${id}/finalize`, { method: 'POST' });
    if (!mounted.current) return;
    setAssets(previous => [asset, ...previous.filter(item => item.id !== asset.id)]); onChange(asset); onDuration(Math.ceil(asset.durationSeconds / 60)); setPending(null); setProgress(100);
  }
  async function uploadFile(file: File) {
    setError(''); setProgress(0); loading(true); setPhase('Проверяем запись…');
    try {
      if (!capabilities?.uploadEnabled) throw new Error('Сначала подключите видеохранилище.');
      const contentType = mimeTypes[file.name.split('.').pop()?.toLowerCase() ?? ''];
      if (!contentType) throw new Error('Поддерживаются MP4, WebM и MOV. Для совместимости рекомендуем MP4 H.264/AAC.');
      if (!file.size || file.size > capabilities.maxVideoBytes) throw new Error(`Размер записи должен быть от 1 байта до ${Math.round(capabilities.maxVideoBytes / 1024 / 1024)} МБ.`);
      const durationSeconds = await metadata(file);
      if (durationSeconds > capabilities.maxVideoMinutes * 60) throw new Error(`Разделите запись на части до ${capabilities.maxVideoMinutes} минут.`);
      onDuration(Math.ceil(durationSeconds / 60));
      const reservation = await api<{ id: string; pathname: string; clientToken: string }>('/media/uploads', { method: 'POST', body: JSON.stringify({ courseId, name: file.name, contentType, size: file.size, durationSeconds }) });
      controller.current = new AbortController(); setPhase('Загружаем видео…');
      await put(reservation.pathname, file, { access: 'public', contentType, token: reservation.clientToken, multipart: file.size > 8 * 1024 * 1024,
        abortSignal: controller.current.signal, onUploadProgress: event => { if (mounted.current) setProgress(Math.floor(event.percentage)); } });
      setPending(reservation.id); setPhase('Проверяем файл в хранилище…'); await finish(reservation.id);
    } catch (cause) {
      if (mounted.current) setError(controller.current?.signal.aborted ? 'Загрузка отменена. Можно выбрать файл снова.' : cause instanceof Error && !/vercel_blob|token=/i.test(cause.message) ? cause.message : 'Ошибка загрузки. Проверьте подключение и настройки Vercel Blob.');
    } finally { loading(false); controller.current = null; if (inputRef.current) inputRef.current.value = ''; }
  }
  async function retry() { if (!pending) return; setError(''); loading(true); try { await finish(pending); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Файл ещё недоступен.'); } finally { loading(false); } }
  async function remove() {
    if (!value || !window.confirm(`Удалить файл «${value.name}» из хранилища?`)) return;
    loading(true); setError('');
    try { await api(`/media/${value.id}`, { method: 'DELETE' }); setAssets(items => items.filter(item => item.id !== value.id)); onChange(null); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Не удалось удалить видео.'); }
    finally { loading(false); }
  }
  return <div className="video-upload">
    <div className="video-upload-heading"><FileVideo size={21} /><div><strong>Запись лекции</strong><p>MP4, WebM или MOV · до 500 МБ · до 120 минут</p></div></div>
    {capabilities && !capabilities.uploadEnabled && <p className="video-setup-note">Видеохранилище ещё не подключено. Администратору нужно создать публичный Vercel Blob Store и добавить BLOB_READ_WRITE_TOKEN на сервере.</p>}
    <input ref={inputRef} type="file" accept=".mp4,.webm,.mov,video/mp4,video/webm,video/quicktime" aria-label="Файл видеолекции" disabled={busy || !capabilities?.uploadEnabled} onChange={event => { const file = event.target.files?.[0]; if (file) void uploadFile(file); }} />
    {!busy && <button type="button" className="button button-secondary" disabled={!capabilities?.uploadEnabled} onClick={() => inputRef.current?.click()}><CloudUpload size={17} />Выбрать видео с компьютера</button>}
    {busy && <div className="video-upload-progress" role="status"><span><Loader2 size={16} className="video-spin" />{phase} {progress}%</span><progress max={100} value={progress} aria-label="Загрузка видео" />{controller.current && <button type="button" className="button button-secondary" onClick={() => controller.current?.abort()}><X size={15} />Отменить загрузку</button>}</div>}
    {assets.length > 0 && <label>Или выберите ранее загруженную запись<select className="field" disabled={busy} value={value?.id ?? ''} onChange={event => { const asset=assets.find(asset => asset.id === event.target.value) ?? null; onChange(asset); if(asset)onDuration(Math.ceil(asset.durationSeconds/60)); }}><option value="">Выберите запись</option>{assets.map(asset => <option key={asset.id} value={asset.id}>{asset.name} · {(asset.size / 1024 / 1024).toFixed(1)} МБ</option>)}</select></label>}
    {value && <div className="video-upload-selected"><Check size={17} /><span><strong>{value.name}</strong><small>Загружено · {(value.size / 1024 / 1024).toFixed(1)} МБ</small></span><button type="button" className="account-icon-link" aria-label="Удалить выбранный видеофайл" disabled={busy} onClick={() => void remove()}><Trash2 size={17} /></button></div>}
    {error && <p className="account-alert error" role="alert">{error}</p>}
    {pending && !busy && <button type="button" className="button button-secondary" onClick={() => void retry()}>Повторить проверку загруженного файла</button>}
    <p className="video-upload-disclosure">Файл хранится в облаке и доступен по прямой ссылке. После добавления урока откройте его, чтобы создать ИИ-конспект по записи.</p>
  </div>;
}
