import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { BookOpen, Check, CheckCheck, FileText, Play, Save, StickyNote, Volume2 } from 'lucide-react';
import type { Lesson } from '../types';
import Quiz from './Quiz';
import VideoSummary from './VideoSummary';
import { MarkdownArticle } from './MarkdownArticle';

interface LessonViewerProps {
  lesson: Lesson;
  note: string;
  savedScore?: number;
  canSave: boolean;
  canPreviewTest: boolean;
  onSaveNote: (text: string) => Promise<void>;
  onPass: () => void;
}
export interface LessonViewerHandle { flush: () => Promise<void> }

const LessonViewer = forwardRef<LessonViewerHandle, LessonViewerProps>(function LessonViewer({ lesson, note, savedScore, canSave, canPreviewTest, onSaveNote, onPass }, ref) {
  const [draft, setDraft] = useState(note);
  const [saveState, setSaveState] = useState<'saved' | 'pending' | 'error'>('saved');
  const [saveError, setSaveError] = useState('');
  const [retryVersion, setRetryVersion] = useState(0);
  const [videoError, setVideoError] = useState(false);
  const [videoStarted, setVideoStarted] = useState(false);
  const [youtubeStart, setYoutubeStart] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const saveRef = useRef(onSaveNote);
  const draftRef = useRef(draft);
  const noteRef = useRef(note);
  const timerRef = useRef<number>();
  saveRef.current = onSaveNote;
  draftRef.current = draft;
  noteRef.current = note;

  useImperativeHandle(ref, () => ({ flush: async () => {
    if (!canSave || draftRef.current === noteRef.current) return;
    window.clearTimeout(timerRef.current);
    setSaveState('pending'); setSaveError('');
    try { await saveRef.current(draftRef.current); setSaveState('saved'); }
    catch (error) {
      setSaveState('error');
      setSaveError(error instanceof Error ? error.message : 'Не удалось сохранить конспект.');
      throw error;
    }
  } }), [canSave]);

  useEffect(() => {
    if (draft === note) { setSaveState('saved'); return; }
    if (!canSave) return;
    let active = true;
    setSaveState('pending');
    setSaveError('');
    const timer = window.setTimeout(() => {
      void saveRef.current(draft).then(() => { if (active) setSaveState('saved'); }).catch((error: unknown) => {
        if (active) { setSaveState('error'); setSaveError(error instanceof Error ? error.message : 'Не удалось сохранить конспект.'); }
      });
    }, 650);
    timerRef.current = timer;
    return () => { active = false; window.clearTimeout(timer); };
  }, [draft, note, canSave, retryVersion]);

  const videoUrl = lesson.videoUrl || '';
  const isDemoVideo = /\/sample\//i.test(videoUrl);
  const youtubeMatch = videoUrl.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([\w-]{11})/);

  return <div className="lesson-viewer">
    {lesson.type === 'quiz' ? <Quiz lessonId={lesson.id} questions={lesson.quiz || []} savedScore={savedScore} onPass={onPass} canSave={canSave} canPreview={canPreviewTest} /> : <>
      {lesson.type === 'video' && <div className="lesson-video-wrap">
        {youtubeMatch ? <iframe className="lesson-video" src={`https://www.youtube-nocookie.com/embed/${youtubeMatch[1]}?start=${youtubeStart}${youtubeStart ? '&autoplay=1' : ''}`} title={lesson.title} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen /> : videoUrl && !videoError ? <>
          <video ref={videoRef} className="lesson-video" controls={videoStarted} preload="metadata" onError={() => setVideoError(true)} onPlay={() => setVideoStarted(true)} aria-label={lesson.title} src={videoUrl} playsInline />
          {!videoStarted && <button className="lesson-video-cover" onClick={() => { setVideoStarted(true); void videoRef.current?.play().catch(() => setVideoStarted(false)); }} aria-label="Воспроизвести видео"><span className="video-grid" /><span className="video-course-mark"><span className="video-brand-mark">l.</span> lumina <span>classroom</span></span><span className="video-presentation"><span className="eyebrow">УЧИМСЯ, СОЗДАВАЯ</span><strong>{lesson.title}</strong><span className="video-presentation-rule" /><span className="video-presentation-caption">От идеи к осмысленному результату</span></span><span className="video-play"><Play size={26} fill="currentColor" /></span><span className="video-duration"><Volume2 size={14} />{lesson.duration} мин · Видео со звуком</span></button>}
        </> : <div className="lesson-video-unavailable"><Play size={35} /><h3>Видео сейчас недоступно</h3><p>Продолжайте по конспекту ниже. Ваш прогресс сохраняется.</p>{videoUrl && <button className="button button-secondary" onClick={() => { setVideoError(false); setVideoStarted(false); }}>Попробовать снова</button>}</div>}
      </div>}
      {lesson.type === 'video' && isDemoVideo && <p className="lesson-video-demo-note"><Play size={12} /><span><strong>Демонстрационное видео.</strong> Показывает работу плеера. Учебный материал — в конспекте ниже.</span></p>}
      <div className="lesson-reading-heading"><span>{lesson.type === 'video' ? <FileText size={17} /> : <BookOpen size={17} />}{lesson.type === 'video' ? 'Конспект урока' : 'Материал урока'}</span><span>{lesson.duration} мин на изучение</span></div>
      <MarkdownArticle content={lesson.contentText || '## Что вы узнаете\n\nПознакомьтесь с материалом урока, сформулируйте ключевые идеи и сохраните личные заметки ниже. Закрепите знания на практике и переходите к следующему шагу.'} />
      {lesson.type === 'video' && <VideoSummary lesson={lesson} canManage={canPreviewTest} canRead={canSave || canPreviewTest} onSeek={seconds => {
        if (youtubeMatch) setYoutubeStart(seconds);
        else if (videoRef.current) { videoRef.current.currentTime = seconds; void videoRef.current.play().catch(() => {}); }
        document.querySelector('.lesson-video-wrap')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }} />}
    </>}
    <section className="lesson-notes">
      <div className="lesson-notes-heading"><h3><StickyNote size={18} /> Мой конспект</h3><span aria-live="polite">{canSave ? saveState === 'saved' ? <><CheckCheck size={14} />Сохранено</> : saveState === 'error' ? 'Не сохранено' : <><Save size={14} />Сохраняем…</> : <><Check size={14} />Режим знакомства</>}</span></div>
      <textarea aria-label="Личный конспект урока" value={draft} onChange={event => setDraft(event.target.value)} rows={4} maxLength={20000} placeholder={canSave ? 'Главные мысли, интересные идеи и вопросы к уроку…' : 'Запишитесь на курс, чтобы сохранять личный конспект'} disabled={!canSave} />
      {saveState === 'error' && <div className="account-alert error" role="alert"><span>{saveError}</span><button className="button button-secondary" onClick={() => setRetryVersion(value => value + 1)}>Повторить сохранение</button></div>}
      <p>Ваши заметки видны только вам{canSave ? ' и автоматически сохраняются на сервере. Перед переходом к другому уроку дождитесь сохранения.' : '.'}</p>
    </section>
  </div>;
});
export default LessonViewer;
