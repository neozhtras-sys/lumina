import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, ArrowUpRight, Award, BookOpen, Check, Download, Eye, LockKeyhole, ShieldCheck, Sparkles, X } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { useCourseStore } from '../store/useCourseStore';
import type { Course } from '../types';
import '../account.css';


export default function Certificates() {
  const user = useAuthStore(state => state.user);
  const courses = useCourseStore(state => state.courses);
  const [selected, setSelected] = useState<Course | null>(null);
  const [downloaded, setDownloaded] = useState(false);
  const [downloadError,setDownloadError]=useState('');
  const [downloading,setDownloading]=useState(false);
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!selected) return;
    const previous = document.activeElement as HTMLElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.current?.querySelector<HTMLButtonElement>('button')?.focus();
    function keydown(event: KeyboardEvent) {
      if (event.key === 'Escape') setSelected(null);
      if (event.key === 'Tab' && dialog.current) {
        const elements = dialog.current.querySelectorAll<HTMLButtonElement>('button');
        const first = elements[0]; const last = elements[elements.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    }
    document.addEventListener('keydown', keydown);
    return () => { document.body.style.overflow = overflow; document.removeEventListener('keydown', keydown); previous?.focus(); };
  }, [selected]);
  if (!user) return <div className="empty-state"><Award size={40} /><h2>Ваши будущие достижения</h2><p>Войдите и начните учиться, чтобы получить первый сертификат.</p><Link to="/auth" className="button button-primary">Войти в аккаунт</Link></div>;
  const enrolled = courses.filter(course => user.enrolledCourses.includes(course.id));
  const complete = enrolled.filter(course => { const lessons = course.modules.flatMap(module => module.lessons); return lessons.length > 0 && lessons.every(lesson => user.completedLessons.includes(lesson.id)); });
  const inProgress = enrolled.filter(course => !complete.some(item => item.id === course.id)).map(course => { const lessons = course.modules.flatMap(module => module.lessons); const done = lessons.filter(lesson => user.completedLessons.includes(lesson.id)).length; return { course, progress: lessons.length ? Math.round(done / lessons.length * 100) : 0 }; }).sort((a, b) => b.progress - a.progress);
  async function download(course: Course) {
    if (downloading) return;
    setDownloading(true);setDownloadError('');
    try {
      const base=(import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/,'');
      const response=await fetch(`${base}/certificates/${encodeURIComponent(course.id)}/download`,{credentials:'include'});
      if(!response.ok){const data=await response.json().catch(()=>({error:'Не удалось скачать сертификат.'}));throw new Error(data.error);}
      const url=URL.createObjectURL(await response.blob());
      const anchor=document.createElement('a');anchor.href=url;anchor.download=`Lumina-${course.id}.svg`;document.body.appendChild(anchor);anchor.click();anchor.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);setDownloaded(true);window.setTimeout(()=>setDownloaded(false),4000);
    }catch(error){setDownloadError(error instanceof Error?error.message:'Не удалось связаться с сервером.');}
    finally{setDownloading(false);}
  }
  return <motion.div className="account-page certificates-page" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
    <div className="page-heading"><div><span className="eyebrow">ЗНАНИЯ, КОТОРЫМИ МОЖНО ГОРДИТЬСЯ</span><h1>Мои сертификаты</h1><p className="muted">Подтверждение вашего труда и новых возможностей.</p></div><span className="certificate-earned-count"><Award size={17} />{complete.length} получено</span></div>
    {downloadError&&<p className="account-alert error" role="alert">{downloadError}</p>}{downloading&&<p className="account-alert success" role="status">Подготавливаем документ на сервере…</p>}{downloaded && <p className="account-alert success" role="status"><Check size={17} />Сертификат сохранён в формате SVG. Его можно открыть и распечатать в браузере.</p>}
    {complete.length ? <div className="certificate-grid">{complete.map((course, index) => <motion.article className="card certificate-card" key={course.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * .07 }}><button className="certificate-mini" onClick={() => setSelected(course)} aria-label={`Посмотреть сертификат: ${course.title}`}><div className="certificate-mini-border"><span className="certificate-brand">✦ lumina</span><span className="certificate-mini-title">Сертификат</span><span className="certificate-mini-name">{user.name}</span><span className="certificate-mini-course">{course.title}</span><span className="certificate-mini-seal"><Award size={24} /></span></div></button><div className="certificate-card-info"><span className="account-pill"><Check size={11} />Курс завершён</span><h3>{course.title}</h3><p className="muted">{course.author} · {course.modules.flatMap(module => module.lessons).length} уроков</p><div className="certificate-card-actions"><button className="button button-secondary" onClick={() => setSelected(course)}><Eye size={15} />Посмотреть</button><button className="account-icon-link" onClick={() => download(course)} aria-label={`Скачать сертификат: ${course.title}`}><Download size={19} /></button></div></div></motion.article>)}</div> : <section className="card certificates-empty"><div className="certificate-empty-graphic"><div className="certificate-paper"><span>✦ lumina</span><i /><i /><Award size={39} /><span className="certificate-paper-lock"><LockKeyhole size={17} /></span></div><span className="certificate-spark"><Sparkles size={21} /></span></div><span className="eyebrow">ВАША ПЕРВАЯ БОЛЬШАЯ ПОБЕДА ВПЕРЕДИ</span><h2>Этот сертификат будет вашим</h2><p className="muted">Завершите все уроки любого курса — и здесь появится<br className="desktop-break" /> ваше первое подтверждение новых навыков.</p><Link className="button button-primary" to={inProgress[0] ? `/course/${inProgress[0].course.id}` : '/catalog'}>{inProgress[0] ? 'Продолжить обучение' : 'Выбрать первый курс'}<ArrowRight size={17} /></Link><span className="certificates-empty-note"><ShieldCheck size={15} />Выдаётся автоматически за 100% прохождение</span></section>}
    {inProgress.length > 0 && <section className="certificate-next"><div className="account-section-head"><div><h2>Вы уже на пути</h2><p className="muted">Ещё немного практики — и новая цель достигнута</p></div></div><div className="certificate-progress-grid">{inProgress.slice(0, 3).map(({ course, progress }) => <Link className="card certificate-progress-card" to={`/course/${course.id}`} key={course.id}><span className="account-stat-icon lilac"><BookOpen size={21} /></span><div><strong>{course.title}</strong><span className="muted">{progress}% курса пройдено</span><div className="account-progress"><i style={{ width: `${progress}%` }} /></div></div><ArrowUpRight size={18} /></Link>)}</div></section>}
    <AnimatePresence>{selected && <motion.div className="account-modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={event => { if (event.target === event.currentTarget) setSelected(null); }}><motion.div className="certificate-dialog" ref={dialog} role="dialog" aria-modal="true" aria-labelledby="certificate-preview-title" initial={{ y: 20, scale: .97 }} animate={{ y: 0, scale: 1 }} exit={{ y: 10, opacity: 0 }}><button className="account-modal-close" onClick={() => setSelected(null)} aria-label="Закрыть сертификат"><X size={20} /></button><div className="certificate-full"><span className="certificate-brand">✦ lumina</span><span className="eyebrow">ОБРАЗОВАТЕЛЬНАЯ ПЛАТФОРМА</span><h2 id="certificate-preview-title">Сертификат</h2><p>подтверждает успешное прохождение курса</p><h3>{user.name}</h3><span className="certificate-full-line" /><strong>{selected.title}</strong><Award size={37} /><span className="certificate-number">Номер сертификата выдаётся сервером</span><small>Демонстрационный сертификат учебного проекта</small></div><div className="certificate-dialog-foot"><span><ShieldCheck size={15} />Все уроки курса завершены</span><button className="button button-primary" onClick={() => download(selected)}><Download size={16} />Скачать SVG</button></div></motion.div></motion.div>}</AnimatePresence>
  </motion.div>;
}
