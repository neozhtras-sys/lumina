import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Award, BookOpen, Check, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, Clock3, FileText, GraduationCap, List, LockKeyhole, Play, Sparkles, X } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { isAdministrator } from '../lib/permissions';
import { useCourseStore } from '../store/useCourseStore';
import { getCourseProgress, getLessons, getResumeLesson } from '../lib/course';
import type { Lesson } from '../types';
import { lessonsLabel } from '../lib/format';
import ProgressBar from '../components/ProgressBar';
import LessonViewer, { type LessonViewerHandle } from '../components/LessonViewer';
import '../player.css';

const lessonIcon = (type: Lesson['type'], size = 16) => type === 'video' ? <Play size={size} /> : type === 'quiz' ? <GraduationCap size={size} /> : <FileText size={size} />;

export default function CoursePlayer() {
  const {state} = useLocation();
  const { courseId } = useParams();
  const [search, setSearch] = useSearchParams();
  const course = useCourseStore(state => state.courses.find(item => item.id === courseId));
  const user = useAuthStore(state => state.user);
  const enroll = useAuthStore(state => state.enroll);
  const completeLesson = useAuthStore(state => state.completeLesson);
  const saveNote = useAuthStore(state => state.saveNote);
  const setLastLesson = useAuthStore(state => state.setLastLesson);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showCelebration, setShowCelebration] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const celebrationRef = useRef<HTMLElement>(null);
  const viewerRef = useRef<LessonViewerHandle>(null);
  const lessons = course ? getLessons(course) : [];
  const requestedLesson = search.get('lesson');
  const lesson = lessons.find(item => item.id === requestedLesson) || (course ? getResumeLesson(course, user) : undefined);
  const lessonIndex = lesson ? lessons.findIndex(item => item.id === lesson.id) : -1;
  const module = course?.modules.find(item => item.lessons.some(itemLesson => itemLesson.id === lesson?.id));
  const enrolled = !!user?.enrolledCourses.includes(courseId || '');
  const teacherPreview = user?.role === 'teacher';
  const canPreviewTest = user?.role === 'teacher' && course?.authorId === user.id;
  const canSave = !!user && user.role === 'student' && enrolled;
  const progress = course ? getCourseProgress(course, user) : 0;
  const done = !!lesson && !!user?.completedLessons.includes(lesson.id);

  useEffect(() => {
    if (lesson && requestedLesson !== lesson.id) setSearch({ lesson: lesson.id }, { replace: true });
  }, [lesson?.id, requestedLesson, setSearch]);

  useEffect(() => {
    let active = true;
    if (canSave && courseId && lesson?.id) void setLastLesson(courseId, lesson.id).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Не удалось сохранить текущий урок.');
    });
    return () => { active = false; };
  }, [courseId, lesson?.id, canSave, setLastLesson]);

  useEffect(() => {
    setShowCelebration(false);
    setCollapsed({});
  }, [courseId]);

  useEffect(() => {
    if (!showCelebration && !sidebarOpen) return;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const oldFocus = document.activeElement as HTMLElement | null;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setShowCelebration(false); setSidebarOpen(false); }
      if (event.key === 'Tab' && showCelebration && celebrationRef.current) {
        const controls = celebrationRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled])');
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => { document.body.style.overflow = oldOverflow; document.removeEventListener('keydown', onKeyDown); oldFocus?.focus(); };
  }, [showCelebration, sidebarOpen]);

  if (!course || !lesson) return <section className="player player-not-found"><span className="player-empty-icon"><BookOpen size={32} /></span><h1>Дисциплина недоступна</h1><p>Проверьте адрес или выберите дисциплину в каталоге.</p><Link className="button button-primary" to="/catalog"><ArrowLeft size={17} />Открыть каталог</Link></section>;

  const currentCourse = course;
  const currentLesson = lesson;

  async function goToLesson(id: string) {
    try {
      await viewerRef.current?.flush();
      setSearch({ lesson: id });
      setSidebarOpen(false);
      setError('');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Сначала сохраните конспект.'); }
  }

  function checkCourseComplete() {
    const completed = useAuthStore.getState().user?.completedLessons || [];
    if (lessons.every(item => completed.includes(item.id))) setShowCelebration(true);
  }

  async function nextLesson() {
    if (!canSave || busy) return;
    setBusy(true); setError('');
    try {
      await viewerRef.current?.flush();
      if (!done && currentLesson.type !== 'quiz') await completeLesson(currentCourse.id, currentLesson.id);
      const completed = useAuthStore.getState().user?.completedLessons || [];
      if (!completed.includes(currentLesson.id)) return;
      if (lessons.every(item => completed.includes(item.id))) setShowCelebration(true);
      else if (lessonIndex < lessons.length - 1) await goToLesson(lessons[lessonIndex + 1].id);
      else {
        const next = lessons.find(item => !completed.includes(item.id));
        if (next) await goToLesson(next.id);
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Не удалось сохранить прогресс. Повторите попытку.'); }
    finally { setBusy(false); }
  }

  async function joinCourse() {
    if (busy) return;
    setBusy(true); setError('');
    try { await enroll(currentCourse.id); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Не удалось записаться на дисциплину.'); }
    finally { setBusy(false); }
  }

  return <section className="player">
    <div className="player-topbar"><Link to="/catalog" className="player-back"><ArrowLeft size={17} />К каталогу</Link><span className="player-topbar-separator">/</span><span>{course.title}</span><span className="player-topbar-label"><span />Учебная комната</span></div>
    <div className="player-course-heading"><div><span className="eyebrow">{course.category} <span>·</span> {course.level}</span><h1>{course.title}</h1><p><span className="player-author-avatar">{course.author.split(' ').map(part => part[0]).slice(0, 2).join('')}</span>{course.author}<span className="player-dot">·</span><Clock3 size={14} />{course.duration}<span className="player-dot">·</span>{lessonsLabel(lessons.length)}</p></div><div className="player-course-heading-action">{isAdministrator(user?.role) ? <Link className="button button-secondary" to="/admin">Управление доступом</Link> : teacherPreview ? <span className="player-preview-badge"><GraduationCap size={16} />Предпросмотр преподавателя</span> : enrolled ? <span className="player-enrolled-badge"><CircleCheck size={16} />Вы записаны на дисциплину</span> : user ? <button className="button button-primary" disabled={busy} onClick={() => void joinCourse()}>{busy ? 'Записываем…' : 'Записаться на дисциплину'}<ArrowRight size={17} /></button> : <Link className="button button-primary" to="/auth">Войти для записи<ArrowRight size={17} /></Link>}</div></div>
    {error && <p className="account-alert error" role="alert">{error}</p>}
    <div className="player-layout">
      <AnimatePresence>{sidebarOpen && <motion.button className="player-sidebar-overlay" aria-label="Закрыть содержание" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSidebarOpen(false)} />}</AnimatePresence>
      <aside className={`player-sidebar ${sidebarOpen ? 'is-open' : ''}`} aria-label="Содержание дисциплины">
        <div className="player-sidebar-heading"><h2>Содержание дисциплины</h2><button className="player-icon-button player-mobile-close" aria-label="Закрыть содержание" onClick={() => setSidebarOpen(false)}><X size={20} /></button></div>
        {!teacherPreview && <div className="player-sidebar-progress"><div><strong>{Math.round(progress)}%</strong><span>пройдено</span><span>{lessons.filter(item => user?.completedLessons.includes(item.id)).length}/{lessons.length}</span></div><ProgressBar value={progress} /></div>}
        <nav>{course.modules.map((courseModule, moduleIndex) => {
          const moduleDone = courseModule.lessons.filter(item => user?.completedLessons.includes(item.id)).length;
          return <section className="player-module" key={courseModule.id}>
            <button className="player-module-toggle" onClick={() => setCollapsed(previous => ({ ...previous, [courseModule.id]: !previous[courseModule.id] }))} aria-expanded={!collapsed[courseModule.id]} aria-controls={`module-${courseModule.id}`}><span className="player-module-number">{String(moduleIndex + 1).padStart(2, '0')}</span><span><span className="player-module-title">{courseModule.title}</span><small>{moduleDone} из {courseModule.lessons.length} уроков</small></span><ChevronDown size={15} className={collapsed[courseModule.id] ? 'is-collapsed' : ''} /></button>
            {!collapsed[courseModule.id] && <div id={`module-${courseModule.id}`} className="player-module-lessons">{courseModule.lessons.map(item => {
              const isDone = !!user?.completedLessons.includes(item.id);
              return <button key={item.id} onClick={() => goToLesson(item.id)} className={`player-lesson-link ${item.id === lesson.id ? 'is-active' : ''} ${isDone ? 'is-done' : ''}`} aria-current={item.id === lesson.id ? 'step' : undefined}><span className="player-lesson-icon">{isDone ? <CircleCheck size={17} /> : lessonIcon(item.type)}</span><span><span>{item.title}</span><small>{item.type === 'quiz' ? 'Тест' : item.type === 'video' ? 'Видео' : 'Лекция'} <span>·</span> {item.duration} мин</small></span>{item.id === lesson.id && <span className="player-current-dot" />}</button>;
            })}</div>}
          </section>;
        })}</nav>
        <div className="player-sidebar-help"><span><Sparkles size={17} /></span><div><strong>Порядок работы</strong><p>Изучите лекции и пройдите тесты минимум на 70%. Завершённые уроки учитываются в прогрессе.</p></div></div>
      </aside>
      <div className="player-workspace">
        <button className="player-mobile-contents button button-secondary" onClick={() => setSidebarOpen(true)}><List size={17} />Содержание дисциплины<span>{lessonIndex + 1}/{lessons.length}</span></button>
        <div className="player-lesson-breadcrumb"><span>Модуль {course.modules.findIndex(item => item.id === module?.id) + 1}</span><ChevronRight size={13} /><span>{module?.title}</span></div>
        <div className="player-lesson-heading"><div><h2>{lesson.title}</h2><p><span>{lessonIcon(lesson.type, 14)}{lesson.type === 'quiz' ? 'Практический тест' : lesson.type === 'video' ? 'Видеоурок' : 'Лекция'}</span><span><Clock3 size={14} />{lesson.duration} мин</span></p></div>{done && <span className="player-lesson-completed"><Check size={15} />Пройден</span>}</div>
        {!canSave && <div className="player-preview-notice"><LockKeyhole size={17} /><p>{teacherPreview ? 'Предпросмотр преподавателя: материалы и тесты доступны без сохранения прогресса.' : 'Материалы доступны для просмотра. Запишитесь на дисциплину, чтобы сохранять конспекты и прогресс.'}</p></div>}
        <AnimatePresence mode="wait"><motion.div key={lesson.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -7 }} transition={{ duration: .2 }}>
          {canPreviewTest && state?.lessonId === lesson.id && typeof state.analysisNotice === 'string' && <p role="status" className="video-setup-note">Урок сохранён. {state.analysisNotice}</p>}
          <LessonViewer ref={viewerRef} key={`${lesson.id}-${user?.id || 'guest'}`} lesson={lesson} note={user?.notes[lesson.id] || ''} savedScore={user?.quizScores[lesson.id]} canSave={canSave} canPreviewTest={canPreviewTest} onSaveNote={text => saveNote(lesson.id, text)} onPass={checkCourseComplete} />
        </motion.div></AnimatePresence>
        <div className="player-lesson-footer"><button className="button button-secondary" disabled={lessonIndex === 0 || busy} onClick={() => goToLesson(lessons[lessonIndex - 1].id)}><ChevronLeft size={17} />Предыдущий урок</button>{canSave ? <button className="button button-primary" disabled={busy || (lesson.type === 'quiz' && !done)} onClick={() => void nextLesson()}>{busy ? 'Сохраняем…' : done ? (lessonIndex === lessons.length - 1 ? 'Завершить дисциплину' : 'Следующий урок') : lesson.type === 'quiz' ? 'Сначала пройдите тест' : 'Завершить и продолжить'}{done ? <ArrowRight size={17} /> : <Check size={17} />}</button> : lessonIndex < lessons.length - 1 ? <button className="button button-primary" onClick={() => goToLesson(lessons[lessonIndex + 1].id)}>Следующий урок<ArrowRight size={17} /></button> : <Link className="button button-primary" to="/catalog">Вернуться к каталогу<ArrowRight size={17} /></Link>}</div>
        <p className="player-footer-note">Для завершения дисциплины пройдите все уроки и тесты.</p>
      </div>
    </div>
    <AnimatePresence>{showCelebration && <motion.div className="player-celebration-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setShowCelebration(false)}><motion.section ref={celebrationRef} role="dialog" aria-modal="true" aria-labelledby="course-complete-heading" className="player-celebration" initial={{ opacity: 0, scale: .9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} onClick={event => event.stopPropagation()}><button className="player-icon-button celebration-close" aria-label="Закрыть результат" onClick={() => setShowCelebration(false)} autoFocus><X size={20} /></button><div className="player-celebration-icon"><Award size={45} /></div><span className="eyebrow">ПРОГРАММА ДИСЦИПЛИНЫ ПРОЙДЕНА</span><h2 id="course-complete-heading">Дисциплина завершена</h2><p>Вы завершили все уроки дисциплины «{course.title}». Сертификат доступен в личном кабинете.</p><Link to="/certificates" className="button button-primary">Открыть сертификат<ArrowRight size={17} /></Link><button className="player-celebration-dismiss" onClick={() => setShowCelebration(false)}>Вернуться к материалам</button></motion.section></motion.div>}</AnimatePresence>
  </section>;
}
