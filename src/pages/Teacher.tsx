import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Archive, ArrowRight, ArrowUpRight, BookOpen, Check, FileText, GraduationCap, Layers3, Pencil, Plus, Presentation, Users, Video, X } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { useCourseStore } from '../store/useCourseStore';
import type { Course, Lesson, LessonType } from '../types';
import { api } from '../lib/api';
import { countLabel, lessonsLabel } from '../lib/format';
import '../account.css';
import VideoUpload from '../components/VideoUpload';
import type { VideoAsset } from '../types/media';
import { useNavigate } from 'react-router-dom';

function TeacherModal({ title, subtitle, close, children }: { title: string; subtitle: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current?.querySelector<HTMLInputElement>('input')?.focus();
    function keyboard(event: KeyboardEvent) {
      if (event.key === 'Escape') close();
      if (event.key === 'Tab' && ref.current) {
        const elements = ref.current.querySelectorAll<HTMLElement>('button:not([disabled]), input, select, textarea, [href]');
        const first = elements[0]; const last = elements[elements.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    }
    document.addEventListener('keydown', keyboard);
    return () => { document.body.style.overflow = originalOverflow; document.removeEventListener('keydown', keyboard); previous?.focus(); };
  }, [close]);
  return <motion.div className="account-modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={event => { if (event.target === event.currentTarget) close(); }}><motion.div className="account-modal" ref={ref} role="dialog" aria-modal="true" aria-labelledby="teacher-modal-title" initial={{ opacity: 0, y: 24, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 15 }}><button className="account-modal-close" aria-label="Закрыть" onClick={close}><X size={19} /></button><span className="eyebrow">СТУДИЯ ПРЕПОДАВАТЕЛЯ</span><h2 id="teacher-modal-title">{title}</h2><p className="muted">{subtitle}</p>{children}</motion.div></motion.div>;
}

export default function Teacher() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const { courses, addCourse, addModule, addLesson, updateCourse, archiveCourse } = useCourseStore();
  const [modal, setModal] = useState<'course' | 'module' | 'lesson' | 'edit' | null>(null);
  const [busy, setBusy] = useState(false);
  const [overview, setOverview] = useState<{ students: number; courses: number; lessons: number } | null>(null);
  const [overviewError, setOverviewError] = useState('');
  const [status, setStatus] = useState<'draft' | 'published' | 'archived'>('draft');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [courseTitle, setCourseTitle] = useState('');
  const [moduleTitle, setModuleTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Программирование');
  const [level, setLevel] = useState('Для начинающих');
  const [lessonTitle, setLessonTitle] = useState('');
  const [content, setContent] = useState('');
  const [courseId, setCourseId] = useState('');
  const [moduleId, setModuleId] = useState('');
  const [type, setType] = useState<LessonType>('text');
  const [duration, setDuration] = useState(10);
  const [summaryLanguage, setSummaryLanguage] = useState<'ru' | 'kk'>('ru');
  const [videoUrl, setVideoUrl] = useState('');
  const [videoSource, setVideoSource] = useState<'upload' | 'link'>('upload');
  const [videoAsset, setVideoAsset] = useState<VideoAsset | null>(null);
  const [uploading, setUploading] = useState(false);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '', '', '']);
  const [correctAnswer, setCorrectAnswer] = useState(0);
  const [explanation, setExplanation] = useState('');
  const [query,setQuery]=useState('');
  const [visibility,setVisibility]=useState('all');
  const owned = courses.filter(course => course.authorId === user?.id);
  const visible=owned.filter(course=>course.title.toLocaleLowerCase().includes(query.toLocaleLowerCase())&&(visibility==='all'||course.status===visibility));
  const selected = owned.find(course => course.id === courseId);
  const closeModal = useCallback(() => { if (!busy && !uploading) setModal(null); }, [busy, uploading]);
  useEffect(() => {
    if (user?.role !== 'teacher') return;
    let active = true;
    void api<{ students: number; courses: number; lessons: number }>('/teacher/overview').then(result => {
      if (active) { setOverview(result); setOverviewError(''); }
    }).catch((cause: unknown) => { if (active) setOverviewError(cause instanceof Error ? cause.message : 'Не удалось загрузить статистику.'); });
    return () => { active = false; };
  }, [user?.id, user?.role, courses]);
  function openCourse() { setError(''); setCourseTitle(''); setDescription(''); setLessonTitle(''); setContent(''); setStatus('draft'); setModal('course'); }
  function openEdit(course: Course) {
    setCourseId(course.id); setCourseTitle(course.title); setDescription(course.description);
    setCategory(course.category); setLevel(course.level); setStatus(course.status || 'published'); setError(''); setModal('edit');
  }
  function openModule(id: string) {
    setCourseId(id); setModuleTitle(''); setError(''); setModal('module');
  }
  function openLesson(id?: string) {
    const course = owned.find(item => item.id === id) ?? owned[0];
    setCourseId(course?.id ?? ''); setModuleId(course?.modules[0]?.id ?? '');
    setLessonTitle(''); setContent(''); setVideoUrl(''); setVideoAsset(null); setVideoSource('upload'); setQuestion(''); setOptions(['', '', '', '']); setExplanation(''); setCorrectAnswer(0); setDuration(10); setType('text'); setError(''); setModal('lesson');
  }
  function announce(text: string) { setNotice(text); setTimeout(() => setNotice(''), 5000); }
  async function createCourse(event: FormEvent) {
    event.preventDefault(); setError('');
    if (!user || courseTitle.trim().length < 5 || description.trim().length < 20 || lessonTitle.trim().length < 3 || content.trim().length < 30) { setError('Заполните все поля. Название курса — от 5 символов, описание — от 20, материал — от 30.'); return; }
    setBusy(true);
    try {
      await addCourse({ title: courseTitle.trim(), description: description.trim(), category, author: user.name, authorRole: 'Преподаватель', duration: '10 мин', thumbnail: courses.find(course => course.category === category)?.thumbnail ?? 'code', level, status, modules: [{ id: 'new-module', title: 'Знакомство с дисциплиной', lessons: [{ id: 'new-lesson', title: lessonTitle.trim(), duration: 10, type: 'text', contentText: content.trim() }] }] });
      setModal(null); announce(status === 'published' ? 'Дисциплина опубликована и доступна студентам.' : 'Черновик сохранён. Добавьте материалы и опубликуйте дисциплину в настройках.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Не удалось создать дисциплину.'); }
    finally { setBusy(false); }
  }
  async function createLesson(event: FormEvent) {
    event.preventDefault(); setError('');
    if (uploading) { setError('Дождитесь загрузки видеозаписи.'); return; }
    if (!selected || !selected.modules.some(module => module.id === moduleId)) { setError('Выберите курс и модуль.'); return; }
    if (lessonTitle.trim().length < 3 || duration < 1 || duration > 180) { setError('Введите название от 3 символов и длительность от 1 до 180 минут.'); return; }
    const draft: Omit<Lesson, 'id'> = { title: lessonTitle.trim(), duration, type };
    if (type === 'text') { if (content.trim().length < 30) { setError('Добавьте материал урока: минимум 30 символов.'); return; } draft.contentText = content.trim(); }
    if (type === 'video') {
      if (videoSource === 'upload') {
        if (!videoAsset) { setError('Загрузите видео или выберите ранее загруженную запись.'); return; }
        draft.videoAssetId = videoAsset.id;
      } else {
        try { const url = new URL(videoUrl); if (url.protocol !== 'https:') throw new Error(); } catch { setError('Укажите корректную HTTPS-ссылку на видео.'); return; }
        draft.videoUrl = videoUrl.trim();
      }
      draft.contentText = content.trim() || 'Посмотрите запись лекции. Конспект по видео появится ниже после публикации преподавателем.';
    }
    if (type === 'quiz') {
      if (question.trim().length < 5 || options.some(option => !option.trim()) || new Set(options.map(option => option.trim().toLowerCase())).size !== 4) { setError('Введите вопрос и четыре разных варианта ответа.'); return; }
      draft.quiz = [{ id: 'new-question', question: question.trim(), options: options.map(option => option.trim()), correctAnswer, explanation: explanation.trim() || 'Обратите внимание на ключевые понятия из материалов модуля.' }];
    }
    setBusy(true);
    try { const {lessonId, analysisNotice} = await addLesson(courseId, moduleId, draft, type === 'video' ? summaryLanguage : undefined); setModal(null); if (type === 'video') navigate(`/course/${courseId}?lesson=${lessonId}`, {state:{lessonId, analysisNotice}}); else announce('Урок добавлен в выбранный модуль.'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Не удалось добавить урок.'); }
    finally { setBusy(false); }
  }
  async function createModule(event: FormEvent) {
    event.preventDefault(); setError('');
    if (!owned.some(course => course.id === courseId) || moduleTitle.trim().length < 2) {
      setError('Выберите дисциплину и укажите название модуля от 2 символов.'); return;
    }
    setBusy(true);
    try {
      await addModule(courseId, moduleTitle);
      setModal(null); announce('Модуль сохранён. Теперь добавьте в него уроки.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Не удалось создать модуль.'); }
    finally { setBusy(false); }
  }
  async function saveMetadata(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try { await updateCourse(courseId, { title: courseTitle.trim(), description: description.trim(), category, level, status }); setModal(null); announce('Данные дисциплины обновлены.'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Не удалось обновить дисциплину.'); }
    finally { setBusy(false); }
  }
  async function archive(course: Course) {
    if (!window.confirm(`Перевести дисциплину «${course.title}» в архив? Она исчезнет из каталога студентов. Учебные результаты останутся в базе.`)) return;
    setBusy(true); setError('');
    try { await archiveCourse(course.id); announce('Дисциплина переведена в архив.'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Не удалось архивировать дисциплину.'); }
    finally { setBusy(false); }
  }
  if (user?.role !== 'teacher') return <motion.div className="teacher-gate card" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}><span className="teacher-gate-icon"><Presentation size={36} /></span><span className="eyebrow">СТУДИЯ ПРЕПОДАВАТЕЛЯ</span><h1>Доступ для преподавателей</h1><p className="muted">Роль преподавателя назначает администратор учебной платформы. Войдите в свой преподавательский аккаунт.</p><Link className="button button-primary" to={user ? '/catalog' : '/auth'}>{user ? 'Открыть каталог' : 'Войти'}<ArrowRight size={17} /></Link></motion.div>;
  return <motion.div className="account-page teacher-page" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
    <div className="page-heading"><div><span className="eyebrow">УПРАВЛЕНИЕ УЧЕБНЫМИ МАТЕРИАЛАМИ</span><h1>Мои дисциплины</h1><p className="muted">Соберите программу из модулей, лекций, видео и тестов.</p></div><button className="button button-primary" onClick={openCourse}><Plus size={17} />Создать дисциплину</button></div>
    {notice && <p className="account-alert success" role="status"><Check size={17} />{notice}</p>}
    {!modal && error && <p className="account-alert error" role="alert">{error}</p>}
    {overviewError && <p className="account-alert error" role="alert">{overviewError}</p>}
    <div className="account-stat-grid teacher-stats">{[{ value: overview?.courses, label: 'Дисциплин в управлении', icon: BookOpen, color: 'lilac' }, { value: overview?.lessons, label: 'Учебных материалов', icon: FileText, color: 'mint' }, { value: overview?.students, label: 'Студентов на дисциплинах', icon: Users, color: 'peach' }].map(item => <div className="card account-stat" key={item.label}><span className={`account-stat-icon ${item.color}`}><item.icon size={20} /></span><strong>{item.value ?? '—'}</strong><span>{item.label}</span></div>)}</div>
    <section className="card teacher-course-list"><div className="account-section-head"><div><h2>Дисциплины и материалы</h2><p className="muted">Добавьте модули и уроки. Когда программа готова, опубликуйте дисциплину в настройках.</p></div><span className="account-count">{owned.length} всего</span></div><div className="teacher-filters"><input aria-label="Поиск своих дисциплин" placeholder="Найти дисциплину" value={query} onChange={event=>setQuery(event.target.value)}/><select className="sort-select" aria-label="Видимость дисциплины" value={visibility} onChange={event=>setVisibility(event.target.value)}><option value="all">Все статусы</option><option value="draft">Черновики</option><option value="published">Опубликованные</option><option value="archived">Архив</option></select></div>{visible.length ? visible.map(course => <article className="teacher-course" key={course.id}><div className={`teacher-course-cover teacher-cover-${course.thumbnail}`}><BookOpen size={24} /></div><div className="teacher-course-info"><span className="eyebrow">{course.category}</span><h3>{course.title}</h3><p className="muted">{countLabel(course.modules.length,['модуль','модуля','модулей'])} · {lessonsLabel(course.modules.flatMap(module => module.lessons).length)} · {course.level}</p></div><span className="teacher-published"><span />{course.status === 'archived' ? 'Архив' : course.status === 'draft' ? 'Черновик' : 'Опубликована'}</span><div className="teacher-course-actions"><button className="account-icon-link" disabled={busy} onClick={() => openEdit(course)} aria-label={`Настройки дисциплины ${course.title}`} title="Настройки и публикация"><Pencil size={17} /></button>{course.status !== 'archived' && <button className="account-icon-link" disabled={busy} onClick={() => void archive(course)} aria-label={`Архивировать дисциплину ${course.title}`} title="В архив"><Archive size={17} /></button>}<button className="button button-secondary" disabled={busy} onClick={() => openModule(course.id)}><Layers3 size={15} />Модуль</button><button className="button button-secondary" disabled={busy} onClick={() => openLesson(course.id)}><Plus size={15} />Урок</button><Link className="account-icon-link" to={`/course/${course.id}`} aria-label={`Открыть курс ${course.title}`}><ArrowUpRight size={19} /></Link></div></article>) : <div className="account-mini-empty"><BookOpen size={30} /><p>Дисциплин не найдено</p><button className="button button-primary" onClick={openCourse}>Создать курс</button></div>}</section>
    <AnimatePresence>{modal === 'module' && <TeacherModal title="Создать модуль" subtitle="Объедините связанные уроки в отдельный раздел дисциплины." close={closeModal}><form className="account-form teacher-form" onSubmit={createModule}><fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, display: 'contents' }}><label>Дисциплина<select className="field" value={courseId} onChange={event => setCourseId(event.target.value)} required>{owned.map(course => <option value={course.id} key={course.id}>{course.title}</option>)}</select></label><label>Название модуля<input className="field" value={moduleTitle} onChange={event => setModuleTitle(event.target.value)} required minLength={2} maxLength={120} placeholder="Например, Наследование и полиморфизм" /></label>{error && <p className="account-alert error" role="alert">{error}</p>}<div className="account-form-actions"><button type="button" className="button button-secondary" onClick={closeModal}>Отмена</button><button className="button button-primary">{busy ? 'Сохраняем…' : 'Создать модуль'}<Plus size={16} /></button></div></fieldset></form></TeacherModal>}{modal === 'edit' && <TeacherModal title="Настройки дисциплины" subtitle="Изменения сохраняются в общей базе данных." close={closeModal}><form className="account-form teacher-form" onSubmit={saveMetadata}><fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, display: 'contents' }}><label>Название<input className="field" value={courseTitle} onChange={event => setCourseTitle(event.target.value)} required minLength={5} maxLength={90} /></label><label>Описание<textarea className="field" rows={4} value={description} onChange={event => setDescription(event.target.value)} required minLength={20} /></label><div className="form-two-columns"><label>Категория<input className="field" value={category} onChange={event => setCategory(event.target.value)} required /></label><label>Уровень<input className="field" value={level} onChange={event => setLevel(event.target.value)} required /></label></div><label>Видимость<select className="field" value={status} onChange={event => setStatus(event.target.value as typeof status)}><option value="draft">Черновик — доступен только автору и администратору</option><option value="published">Опубликована — доступна студентам</option><option value="archived">Архив — скрыта из каталога студентов</option></select></label>{error && <p className="account-alert error" role="alert">{error}</p>}<div className="account-form-actions"><button type="button" className="button button-secondary" onClick={closeModal}>Отмена</button><button className="button button-primary">{busy ? 'Сохраняем…' : 'Сохранить изменения'}<Check size={16} /></button></div></fieldset></form></TeacherModal>}{modal === 'course' && <TeacherModal title="Новая дисциплина" subtitle="Начните с описания и первого урока. После публикации курс появится в каталоге." close={closeModal}><form className="account-form teacher-form" onSubmit={createCourse}><fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, display: 'contents' }}><label>Название курса<input className="field" value={courseTitle} onChange={event => setCourseTitle(event.target.value)} required minLength={5} maxLength={90} placeholder="Например, ООП на Java" /></label><label>Описание<textarea className="field" value={description} onChange={event => setDescription(event.target.value)} required minLength={20} rows={3} placeholder="Кому подойдёт курс и чему научатся студенты?" /></label><div className="form-two-columns"><label>Категория<select className="field" value={category} onChange={event => setCategory(event.target.value)}>{['Программирование', 'Мобильная разработка', 'Базы данных', 'Веб-разработка', 'Алгоритмы'].map(item => <option key={item}>{item}</option>)}</select></label><label>Уровень<select className="field" value={level} onChange={event => setLevel(event.target.value)}>{['Для начинающих', 'Средний уровень', 'Продвинутый', 'Для всех'].map(item => <option key={item}>{item}</option>)}</select></label></div><label>Видимость<select className="field" value={status} onChange={event => setStatus(event.target.value as typeof status)}><option value="published">Опубликовать для студентов</option><option value="draft">Сохранить как черновик</option></select></label><div className="teacher-form-divider"><FileText size={17} />Первый урок</div><label>Название урока<input className="field" value={lessonTitle} onChange={event => setLessonTitle(event.target.value)} required minLength={3} maxLength={120} placeholder="Введение в курс" /></label><label>Материал урока<textarea className="field" rows={5} value={content} onChange={event => setContent(event.target.value)} required minLength={30} placeholder="Напишите лекцию. Можно использовать Markdown: заголовки, списки и блоки кода." /></label>{error && <p className="account-alert error" role="alert">{error}</p>}<div className="account-form-actions"><button type="button" className="button button-secondary" onClick={closeModal}>Отмена</button><button className="button button-primary">{busy ? 'Сохраняем…' : status === 'published' ? 'Опубликовать дисциплину' : 'Сохранить черновик'}<ArrowRight size={16} /></button></div></fieldset></form></TeacherModal>}{modal === 'lesson' && <TeacherModal title="Добавить новый урок" subtitle="Выберите формат, подготовьте материал и включите его в программу курса." close={closeModal}><form className="account-form teacher-form" onSubmit={createLesson}><fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, display: 'contents' }}><div className="form-two-columns"><label>Курс<select className="field" value={courseId} onChange={event => { if (uploading) return; setVideoAsset(null); setCourseId(event.target.value); setModuleId(owned.find(course => course.id === event.target.value)?.modules[0]?.id ?? ''); }} required>{owned.map(course => <option value={course.id} key={course.id}>{course.title}</option>)}</select></label><label>Модуль<select className="field" value={moduleId} onChange={event => setModuleId(event.target.value)} required>{selected?.modules.map(module => <option value={module.id} key={module.id}>{module.title}</option>)}</select></label></div><div className="teacher-type-selector">{([{ value: 'text', label: 'Статья', icon: FileText }, { value: 'video', label: 'Видео', icon: Video }, { value: 'quiz', label: 'Тест', icon: GraduationCap }] as const).map(item => <button type="button" className={type === item.value ? 'active' : ''} key={item.value} disabled={uploading} onClick={() => { setType(item.value); setError(''); }}><item.icon size={18} />{item.label}</button>)}</div><div className="form-two-columns lesson-title-fields"><label>Название урока<input className="field" value={lessonTitle} onChange={event => setLessonTitle(event.target.value)} required minLength={3} maxLength={120} placeholder="Тема нового урока" /></label><label>Длительность, мин<input className="field" type="number" min={1} max={type === 'video' ? 120 : 180} value={duration} onChange={event => setDuration(Number(event.target.value))} required /></label></div>{type === 'video' && <label>Язык конспекта<select className="field" value={summaryLanguage} onChange={event => setSummaryLanguage(event.target.value as 'ru' | 'kk')}><option value="ru">Русский</option><option value="kk">Қазақша</option></select><small>После сохранения файла или публичной записи YouTube начнётся подготовка расшифровки и конспекта. Для обработки оставьте урок открытым.</small></label>}{type === 'video' && <><div className="video-source-tabs" role="group" aria-label="Источник видеолекции"><button type="button" disabled={uploading} className={videoSource === 'upload' ? 'active' : ''} onClick={() => setVideoSource('upload')}>Загрузить запись</button><button type="button" disabled={uploading} className={videoSource === 'link' ? 'active' : ''} onClick={() => setVideoSource('link')}>Ссылка на видео</button></div>{videoSource === 'upload' ? <VideoUpload key={courseId} courseId={courseId} value={videoAsset} onChange={setVideoAsset} onBusy={setUploading} onDuration={setDuration} /> : <label>Ссылка на видео<input className="field" type="url" value={videoUrl} onChange={event => setVideoUrl(event.target.value)} required placeholder="https://www.youtube.com/watch?v=…" /><small className="muted">YouTube или HTTPS-ссылка на MP4. Для ИИ-конспекта подходят загруженные записи и публичный YouTube.</small></label>}</>}{(type === 'text' || type === 'video') && <label>{type === 'text' ? 'Материал урока' : 'Описание видео'}<textarea className="field" rows={6} value={content} onChange={event => setContent(event.target.value)} required={type === 'text'} minLength={type === 'text' ? 30 : undefined} placeholder="Используйте Markdown для заголовков, списков и примеров кода." /></label>}{type === 'quiz' && <><label>Вопрос<input className="field" value={question} onChange={event => setQuestion(event.target.value)} required minLength={5} placeholder="Какой ответ верный?" /></label><label>Варианты ответа <small className="muted">Отметьте правильный ответ</small></label><div className="teacher-quiz-options">{options.map((option, index) => <label key={index}><input type="radio" name="correctAnswer" checked={correctAnswer === index} onChange={() => setCorrectAnswer(index)} aria-label={`Вариант ${index + 1} — правильный`} /><input className="field" value={option} onChange={event => setOptions(options.map((value, i) => i === index ? event.target.value : value))} required placeholder={`Вариант ${index + 1}`} aria-label={`Текст варианта ${index + 1}`} /></label>)}</div><label>Объяснение ответа<textarea className="field" rows={2} value={explanation} onChange={event => setExplanation(event.target.value)} placeholder="Помогите студенту понять правильный ответ" /></label></>}{error && <p className="account-alert error" role="alert">{error}</p>}<div className="account-form-actions"><button type="button" className="button button-secondary" onClick={closeModal}>Отмена</button><button className="button button-primary" disabled={uploading}>{busy ? 'Сохраняем…' : uploading ? 'Загружаем видео…' : 'Добавить урок'}<Plus size={16} /></button></div></fieldset></form></TeacherModal>}</AnimatePresence>
  </motion.div>;
}
