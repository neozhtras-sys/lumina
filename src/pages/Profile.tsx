import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowUpRight, Award, BookOpen, Check, CheckCheck, Flame, GraduationCap, Pencil, ShieldCheck, Sparkles, Target, UserRound } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { isAdministrator } from '../lib/permissions';
import { useCourseStore } from '../store/useCourseStore';
import { api } from '../lib/api';
import { courseEntryHref } from '../lib/course';
import '../account.css';

function PasswordForm(){
  const [currentPassword,setCurrent]=useState('');const [newPassword,setNew]=useState('');const [busy,setBusy]=useState(false);const [error,setError]=useState('');const navigate=useNavigate();
  async function submit(e:FormEvent){e.preventDefault();setBusy(true);setError('');try{await api('/auth/password',{method:'POST',body:JSON.stringify({currentPassword,newPassword})});useAuthStore.setState({user:null});useCourseStore.setState({courses:[]});navigate('/auth',{state:{notice:'Пароль изменён. Все прежние сессии завершены — войдите с новым паролем.'}});await useCourseStore.getState().fetchCourses()}catch(err){setError(err instanceof Error?err.message:'Не удалось изменить пароль.')}finally{setBusy(false)}}
  return <section className="password-form card"><h2>Безопасность аккаунта</h2><p className="muted">После изменения пароля потребуется повторный вход на всех устройствах.</p><form className="account-form" onSubmit={e=>void submit(e)}><label>Текущий пароль<input className="field" type="password" autoComplete="current-password" required maxLength={128} value={currentPassword} onChange={e=>setCurrent(e.target.value)}/></label><label>Новый пароль<input className="field" type="password" autoComplete="new-password" required minLength={10} maxLength={128} value={newPassword} onChange={e=>setNew(e.target.value)} placeholder="От 10 символов"/></label>{error&&<p className="account-alert error" role="alert">{error}</p>}<button className="button button-primary" disabled={busy}>{busy?'Сохраняем…':'Изменить пароль'}</button></form></section>;
}

export default function Profile() {
  const user = useAuthStore(state => state.user);
  const updateProfile = useAuthStore(state => state.updateProfile);
  const courses = useCourseStore(state => state.courses);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  if (!user) return <div className="empty-state"><UserRound size={36} /><h2>Ваш профиль ждёт вас</h2><p>Войдите, чтобы увидеть прогресс и достижения.</p><Link className="button button-primary" to="/auth">Войти в аккаунт</Link></div>;
  const enrolled = courses.filter(course => user.enrolledCourses.includes(course.id));
  const lessons = enrolled.flatMap(course => course.modules.flatMap(module => module.lessons));
  const completedCount = lessons.filter(lesson => user.completedLessons.includes(lesson.id)).length;
  const progress = lessons.length ? Math.round(completedCount / lessons.length * 100) : 0;
  const completed = enrolled.filter(course => { const all = course.modules.flatMap(module => module.lessons); return all.length > 0 && all.every(lesson => user.completedLessons.includes(lesson.id)); });
  const activeDays = Object.keys(user.activity).filter(date => user.activity[date] > 0).length;
  const achievements = [
    { title: 'Первый шаг', text: 'Завершите первый урок', earned: completedCount >= 1, icon: Sparkles, color: 'lilac' },
    { title: 'В потоке', text: 'Пройдите 5 уроков', earned: completedCount >= 5, icon: Flame, color: 'peach' },
    { title: 'Точно в цель', text: 'Сдайте тест на 100%', earned: Object.values(user.quizScores).some(score => score >= 100), icon: Target, color: 'mint' },
    { title: 'Новый уровень', text: 'Завершите целый курс', earned: completed.length >= 1, icon: Award, color: 'sand' },
  ];
  async function save(event: FormEvent) {
    event.preventDefault(); setError('');
    if (name.trim().length < 2) { setError('Имя должно содержать минимум 2 символа.'); return; }
    setSaving(true);
    try { await updateProfile(name.trim(), email.trim()); setEditing(false); setSaved(true); setTimeout(() => setSaved(false), 3000); await useCourseStore.getState().fetchCourses(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Не удалось сохранить профиль.'); }
    finally { setSaving(false); }
  }

  return <motion.div className="account-page" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
    <div className="page-heading"><div><span className="eyebrow">ВАШЕ ПРОСТРАНСТВО</span><h1>Мой профиль</h1><p className="muted">Личные данные, настройки и безопасность вашего аккаунта.</p></div><span className="account-status"><span />Вы на правильном пути</span></div>
    <section className="profile-identity card"><div className="profile-avatar">{user.name.split(' ').map(part => part[0]).slice(0, 2).join('')}<span><Check size={12} /></span></div><div className="profile-person"><span className="account-pill"><GraduationCap size={12} />{user.role==='superadmin'?'Суперадминистратор':isAdministrator(user.role) ? 'Администратор' : user.role === 'teacher' ? 'Преподаватель' : 'Студент Lumina'}</span><h2>{user.name}</h2><p className="muted">{user.email}</p></div><button className="button button-secondary" onClick={() => { setEditing(!editing); setName(user.name); setEmail(user.email); setError(''); }}><Pencil size={15} />{editing ? 'Отменить' : 'Редактировать профиль'}</button></section>
    {editing && <motion.form className="card account-edit-form" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} onSubmit={save}><label>Имя<input className="field" required minLength={2} maxLength={70} value={name} onChange={e => setName(e.target.value)} /></label><label>Email<input className="field" type="email" required value={email} onChange={e => setEmail(e.target.value)} /></label><button className="button button-primary" disabled={saving}>{saving ? 'Сохраняем…' : 'Сохранить'}</button>{error && <p className="account-alert error" role="alert">{error}</p>}</motion.form>}
    {saved && <p className="account-alert success" role="status"><Check size={16} />Профиль обновлён</p>}
    {user.role === 'student' && <><div className="account-stat-grid">{[{ value: completed.length, label: 'Курсов завершено', icon: GraduationCap, className: 'lilac' }, { value: completedCount, label: 'Уроков пройдено', icon: CheckCheck, className: 'mint' }, { value: `${progress}%`, label: 'Общий прогресс', icon: Target, className: 'peach' }, { value: activeDays, label: 'Дней с обучением', icon: Flame, className: 'sand' }].map(item => <div className="card account-stat" key={item.label}><span className={`account-stat-icon ${item.className}`}><item.icon size={20} /></span><strong>{item.value}</strong><span>{item.label}</span></div>)}</div>
    <div className="profile-columns"><section className="card profile-learning"><div className="account-section-head"><div><h2>Моё обучение</h2><p className="muted">Ваш прогресс в каждом направлении</p></div><Link to="/my-learning">Все курсы<ArrowUpRight size={15} /></Link></div>{enrolled.length ? enrolled.map(course => { const all = course.modules.flatMap(module => module.lessons); const done = all.filter(lesson => user.completedLessons.includes(lesson.id)).length; const value = all.length ? Math.round(done / all.length * 100) : 0; return <Link key={course.id} className="profile-course" to={courseEntryHref(course,user)}><span className="profile-course-thumb"><BookOpen size={22} /></span><div><strong>{course.title}</strong><span>{done} из {all.length} уроков<span>{value}%</span></span><div className="account-progress"><i style={{ width: `${value}%` }} /></div></div><ArrowUpRight size={18} /></Link>; }) : <div className="account-mini-empty"><BookOpen size={28} /><p>У вас пока нет курсов</p><Link to="/catalog">Открыть каталог →</Link></div>}</section>
    <section className="card profile-achievements"><div className="account-section-head"><div><h2>Достижения</h2><p className="muted">{achievements.filter(item => item.earned).length} из 4 достижений открыто</p></div><Award size={20} /></div><div className="achievements-grid">{achievements.map(item => <div className={`achievement ${item.earned ? 'earned' : 'locked'}`} key={item.title}><span className={`account-stat-icon ${item.color}`}><item.icon size={24} />{item.earned && <i><Check size={10} /></i>}</span><strong>{item.title}</strong><small>{item.text}</small></div>)}</div><Link className="profile-cert-link" to="/certificates"><ShieldCheck size={18} /><span>Мои сертификаты<strong>{completed.length} получено</strong></span><ArrowUpRight size={18} /></Link></section></div>
    </>}
    <PasswordForm/>
  </motion.div>;
}
