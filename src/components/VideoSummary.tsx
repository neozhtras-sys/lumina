import { useEffect, useState } from 'react';
import { BookOpen, Check, Clock3, FileText, Loader2, Pause, Play, Plus, RefreshCw, Save, Sparkles, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import type { MediaCapabilities, VideoChapter, VideoSummary as Summary } from '../types/media';
import type { Lesson } from '../types';
import { MarkdownArticle } from './MarkdownArticle';
import '../video.css';

const time = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
export default function VideoSummary({ lesson, canManage, canRead, onSeek }: { lesson: Lesson; canManage: boolean; canRead: boolean; onSeek: (seconds: number) => void }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [capabilities, setCapabilities] = useState<MediaCapabilities | null>(null);
  const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  const [language, setLanguage] = useState<'ru' | 'kk'>('ru'); const [working, setWorking] = useState(false);
  const [running, setRunning] = useState(false); const [editor, setEditor] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [markdown, setMarkdown] = useState(''); const [notice, setNotice] = useState('');
  const [chapters, setChapters] = useState<VideoChapter[]>([]);
  const base = `/lessons/${encodeURIComponent(lesson.id)}/summary`;
  const pending = summary && !['ready', 'failed'].includes(summary.status);
  const hasChanges = summary?.status === 'ready' && (markdown !== summary.markdown || transcript !== summary.transcript || JSON.stringify(chapters) !== JSON.stringify(summary.chapters));
  const validChapters = chapters.every(chapter => Number.isInteger(chapter.seconds) && chapter.seconds >= 0 && chapter.seconds <= lesson.duration * 60 && chapter.title.trim().length > 0);
  function receive(value: Summary | null) { setSummary(value); setTranscript(value?.transcript ?? ''); setMarkdown(value?.markdown ?? ''); setChapters(value?.chapters ?? []); if(value)setLanguage(value.language); }
  useEffect(() => {
    let active = true;
    if (!canRead && !canManage) { setLoading(false); return; }
    void Promise.all([api<{ summary: Summary | null }>(base), canManage ? api<MediaCapabilities>('/media/capabilities') : Promise.resolve(null)])
      .then(([result, config]) => { if (active) { receive(result.summary); setCapabilities(config); setRunning(!!config?.aiEnabled && !!result.summary && !['ready','failed'].includes(result.summary.status)); } })
      .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : 'Не удалось загрузить конспект.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [base, canManage, canRead]);
  useEffect(() => {
    if (!running || !summary || !pending) return;
    let active = true; let timer: ReturnType<typeof setTimeout>;
    const next = async () => {
      try {
        const result = await api<{ summary: Summary }>(`${base}/step`, { method: 'POST', body: JSON.stringify({ id: summary.id }) });
        if (!active) return;
        receive(result.summary);
        if (['ready', 'failed'].includes(result.summary.status)) { setRunning(false); return; }
        timer = setTimeout(() => { void next(); }, result.summary.status === 'processing' ? 5000 : 750);
      } catch (cause) { if (active) { setError(cause instanceof Error ? cause.message : 'Этап прервался. Обновите статус.'); setRunning(false); } }
    };
    void next();
    return () => { active = false; clearTimeout(timer); };
    // A durable job is advanced sequentially. Do not restart the request on each progress update.
  }, [running, summary?.id, !!pending, base]);
  async function start() {
    if (summary?.status === 'ready' && !window.confirm('Создать конспект заново? Текущий текст, правки и публикация будут заменены новым черновиком.')) return;
    setWorking(true); setError(''); setNotice(''); setEditor(false);
    try { const result = await api<{ summary: Summary }>(`${base}/start`, { method: 'POST', body: JSON.stringify({ language, regenerate: summary?.status === 'ready' }) }); receive(result.summary); setRunning(!['ready', 'failed'].includes(result.summary.status)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Не удалось запустить анализ.'); }
    finally { setWorking(false); }
  }
  async function save(published: boolean) {
    if (!summary) return; setWorking(true); setError(''); setNotice('');
    try { const result = await api<{ summary: Summary }>(base, { method: 'PATCH', body: JSON.stringify({ id: summary.id, markdown, transcript, chapters, published }) }); receive(result.summary); setEditor(false); setNotice(published ? 'Конспект опубликован для студентов дисциплины.' : 'Черновик сохранён. Студенты его не видят.'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Не удалось сохранить конспект.'); }
    finally { setWorking(false); }
  }
  async function refresh() {
    setWorking(true); setError('');
    try { receive((await api<{ summary: Summary | null }>(base)).summary); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Не удалось обновить статус.'); }
    finally { setWorking(false); }
  }
  function download() {
    if (!summary) return;
    const blob = new Blob([`# ${lesson.title}\n\n${summary.markdown}${summary.transcript ? '\n\n## Расшифровка речи\n\n' + summary.transcript : ''}\n\n## Темы записи\n\n${summary.chapters.map(chapter => `- ${time(chapter.seconds)} — ${chapter.title}`).join('\n')}`], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = 'lecture-summary.md'; link.click(); URL.revokeObjectURL(url);
  }
  if (!canManage && !summary && !error) return null;
  return <section className="video-summary" aria-label="Конспект по видеозаписи">
    <div className="video-summary-heading"><span className="video-summary-icon"><Sparkles size={21} /></span><div><h3>Конспект по видеозаписи</h3><p>{canManage ? 'Анализ речи, слайдов и примеров из самой лекции' : 'Материал подготовлен с ИИ и опубликован преподавателем'}</p></div>{summary?.status === 'ready' && <span className={`video-summary-badge ${summary.published ? 'published' : ''}`}>{summary.published ? 'Опубликован' : 'Черновик'}</span>}</div>
    {loading && <p role="status"><Loader2 size={16} className="video-spin" /> Загружаем конспект…</p>}
    {!loading && canManage && !capabilities?.aiEnabled && <p className="video-setup-note">Анализ видео ещё не подключён. Добавьте GEMINI_API_KEY на сервере. Существующие конспекты можно читать и редактировать.</p>}
    {canManage && !loading && !pending && <div className="video-summary-controls"><label>Язык конспекта<select className="field" value={language} disabled={working} onChange={event => setLanguage(event.target.value as 'ru' | 'kk')}><option value="ru">Русский</option><option value="kk">Қазақша</option></select></label><button type="button" className="button button-primary" disabled={working || !capabilities?.aiEnabled} onClick={() => void start()}><Sparkles size={17} />{working ? 'Подождите…' : summary?.status === 'ready' ? 'Создать заново' : summary?.status === 'failed' ? 'Повторить анализ' : 'Создать конспект по видео'}</button></div>}
    {canManage && !summary && !loading && <p className="video-summary-explanation">ИИ получит саму запись. Вы проверите конспект и опубликуете его для студентов. Доступно до 5 запусков в сутки. Анализ поддерживает загруженные файлы и публичные YouTube-видео.</p>}
    {pending && <div className="video-summary-status" role="status"><div><Loader2 size={18} className={running ? 'video-spin' : ''} /><strong>{summary.status === 'uploading' ? 'Передача записи для анализа' : summary.status === 'processing' ? 'Gemini обрабатывает видео' : 'ИИ составляет конспект'}</strong><span>{summary.progress}%</span></div><progress value={summary.progress} max={100} aria-label="Подготовка конспекта" /><p>{running ? 'Оставьте страницу открытой. При выходе задача сохранится; продолжить можно здесь же.' : 'Продолжите обработку с сохранённого этапа. Если другой преподаватель уже запустил её, новый платный запрос не создаётся.'}</p><button type="button" className="button button-secondary" onClick={() => setRunning(value => !value)}>{running ? <Pause size={16} /> : <Play size={16} />}{running ? 'Пауза после текущего этапа' : 'Продолжить анализ'}</button><button type="button" className="button button-secondary" disabled={working} onClick={() => void refresh()}><RefreshCw size={16} />Обновить статус</button></div>}
    {summary?.status === 'failed' && <p className="account-alert error" role="alert">{summary.error}</p>}
    {error && <div className="account-alert error" role="alert"><span>{error}</span><button type="button" className="button button-secondary" disabled={working} onClick={() => void refresh()}>Обновить</button></div>}
    {notice && <p className="account-alert success" role="status"><Check size={16} />{notice}</p>}
    {summary?.status === 'ready' && <>
      {summary.chapters.length > 0 && <nav className="video-chapters" aria-label="Темы видеолекции"><h4><Clock3 size={16} />Темы записи</h4>{summary.chapters.map((chapter, index) => <button key={index} type="button" onClick={() => onSeek(chapter.seconds)}><time>{time(chapter.seconds)}</time><span>{chapter.title}</span><Play size={14} /></button>)}</nav>}
      {editor ? <label className="video-summary-editor">Конспект в Markdown<textarea className="field" value={markdown} onChange={event => setMarkdown(event.target.value)} rows={18} minLength={40} maxLength={40000} /><small>{hasChanges ? 'Есть несохранённые изменения' : 'Изменений нет'}</small></label> : <MarkdownArticle content={summary.markdown} />}
      {editor ? <label className="video-summary-editor">Расшифровка речи<textarea className="field" value={transcript} onChange={event => setTranscript(event.target.value)} rows={10} maxLength={240000} /></label> :
        summary.transcript && <details className="video-transcript"><summary>Расшифровка речи</summary><p>{summary.transcript}</p></details>}
      {editor && <div className="video-chapter-editor"><h4>Темы и таймкоды</h4>{chapters.map((chapter,index)=><div key={index}><label>Время, сек<input className="field" type="number" min={0} max={lesson.duration*60} value={chapter.seconds} onChange={event=>setChapters(items=>items.map((item,i)=>i===index?{...item,seconds:Number(event.target.value)}:item))}/></label><label>Тема<input className="field" maxLength={180} value={chapter.title} onChange={event=>setChapters(items=>items.map((item,i)=>i===index?{...item,title:event.target.value}:item))}/></label><button type="button" className="account-icon-link" aria-label={`Удалить тему ${index+1}`} onClick={()=>setChapters(items=>items.filter((_,i)=>i!==index))}><Trash2 size={16}/></button></div>)}<button type="button" className="button button-secondary" disabled={chapters.length>=32} onClick={()=>setChapters(items=>[...items,{seconds:0,title:''}])}><Plus size={16}/>Добавить тему</button>{!validChapters&&<p className="account-alert error">Введите названия тем и время в пределах длительности урока.</p>}</div>}
      <div className="video-summary-actions">{canManage && <><button type="button" className="button button-secondary" disabled={working} onClick={() => { if (editor && hasChanges && !window.confirm('Закрыть редактор и отменить несохранённые правки?')) return; setMarkdown(summary.markdown); setTranscript(summary.transcript); setChapters(summary.chapters); setEditor(value => !value); }}><FileText size={16} />{editor ? 'Отменить правки' : 'Редактировать'}</button><button type="button" className="button button-secondary" disabled={working || markdown.trim().length < 40 || !validChapters} onClick={() => void save(false)}><Save size={16} />{summary.published ? 'Снять с публикации' : 'Сохранить черновик'}</button><button type="button" className="button button-primary" disabled={working || markdown.trim().length < 40 || !validChapters} onClick={() => void save(true)}><Check size={16} />{summary.published ? 'Сохранить публикацию' : 'Опубликовать конспект'}</button></>}<button type="button" className="button button-secondary" onClick={download}><BookOpen size={16} />Скачать .md</button></div>
      {canManage && <p className="video-summary-explanation">Проверьте термины, примеры и таймкоды перед публикацией. ИИ может ошибаться. Конспект общий для урока; личные заметки студента сохраняются отдельно.</p>}
    </>}
  </section>;
}
