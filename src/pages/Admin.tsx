import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Activity,  ArrowRight, BookOpen, Check, ChevronLeft, ChevronRight, CircleAlert, ClipboardList, GraduationCap, KeyRound, LayoutDashboard, LoaderCircle, Pencil, Plus, RefreshCw, Search, ShieldCheck, UserCheck, UserRound, UserRoundX, Users, X } from 'lucide-react';
import { api } from '../lib/api';
import { countLabel } from '../lib/format';
import { useAuthStore } from '../store/useAuthStore';
import type { AdminStats, AdminUser,  LearningRecord, Role } from '../types';
import '../admin.css';
import { isAdministrator, canAssignRole, canManageAccount } from '../lib/permissions';

type Tab = 'overview' | 'users' | 'learning' | 'audit';
type AuditEvent = { id: string; actorName: string; action: string; targetId: string; createdAt: string };
type UserDraft = { name: string; email: string; password: string; role: Role };
type Dialog = { kind: 'user'; user?: AdminUser } | { kind: 'password'; user: AdminUser } | { kind: 'status'; user: AdminUser };

const roles: Record<Role, string> = { student: 'Студент', teacher: 'Преподаватель', admin: 'Администратор', superadmin:'Суперадминистратор' };
const tabs = [
  { id: 'overview', label: 'Обзор', icon: LayoutDashboard },
  { id: 'users', label: 'Пользователи', icon: Users },
  { id: 'learning', label: 'Успеваемость', icon: GraduationCap },
  { id: 'audit', label: 'Журнал', icon: ClipboardList },
] as const;
const actionLabels: Record<string, string> = {
  'admin.role.grant':'Назначен администратор', 'admin.role.revoke':'Сняты права администратора', 'admin.owner.bootstrap':'Назначен владелец платформы',
  'admin.user.create': 'Создан аккаунт', 'admin.user.update': 'Изменён аккаунт', 'admin.password.reset': 'Сброшен пароль',
  'course.create': 'Создана дисциплина', 'course.update': 'Изменена дисциплина', 'course.archive': 'Дисциплина архивирована',
  'video.reserve': 'Начата загрузка видеозаписи', 'video.upload': 'Загружена видеолекция', 'video.delete': 'Удалён видеофайл',
  'summary.request': 'Запущен анализ видеолекции', 'summary.ready': 'Подготовлен ИИ-конспект', 'summary.publish': 'Опубликован конспект', 'summary.draft': 'Сохранён черновик конспекта',
  'module.create': 'Добавлен модуль', 'lesson.create': 'Добавлен урок', 'profile.update': 'Изменён профиль', 'password.change': 'Изменён пароль',
  'course.enroll': 'Запись на дисциплину', 'lesson.complete': 'Пройден урок', 'quiz.submit': 'Отправлен тест',
  'user.created': 'Создан аккаунт', 'user.updated': 'Изменён аккаунт', 'user.disabled': 'Заблокирован аккаунт', 'user.enabled': 'Разблокирован аккаунт',
  'user.password_reset': 'Сброшен пароль', 'user.password.reset': 'Сброшен пароль', 'course.created': 'Создана дисциплина', 'course.updated': 'Изменена дисциплина',
  'course.archived': 'Дисциплина архивирована', 'module.created': 'Добавлен модуль', 'lesson.created': 'Добавлен урок', 'auth.login': 'Вход в систему', 'auth.register': 'Регистрация',
};
const perPage = 12;
const dateTime = (value: string | null) => value && !Number.isNaN(Date.parse(value)) ? new Intl.DateTimeFormat('ru-KZ', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : 'Нет активности';
const messageFrom = (error: unknown) => error instanceof Error ? error.message : 'Не удалось выполнить запрос. Проверьте соединение и попробуйте снова.';
const isDenied = (error: unknown) => !!error && typeof error === 'object' && 'status' in error && [401, 403].includes(Number(error.status));
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('');

function AdminModal({ title, subtitle, close, busy, children }: { title: string; subtitle: string; close: () => void; busy: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const closeRef = useRef(close);
  const busyRef = useRef(busy);
  closeRef.current = close;
  busyRef.current = busy;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusables = () => Array.from(ref.current?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex="0"]') ?? []).filter(item => item.getClientRects().length > 0);
    (ref.current?.querySelector<HTMLInputElement>('input:not([disabled])') ?? focusables()[0] ?? ref.current)?.focus();
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busyRef.current) closeRef.current();
      if (event.key !== 'Tab') return;
      const elements = focusables();
      const first = elements[0]; const last = elements[elements.length - 1];
      if (!first) { event.preventDefault(); ref.current?.focus(); return; }
      if (event.shiftKey && (document.activeElement === first || !ref.current?.contains(document.activeElement))) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !ref.current?.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', keyboard);
    return () => { document.body.style.overflow = originalOverflow; document.removeEventListener('keydown', keyboard); previous?.focus(); };
  }, []);
  return createPortal(<motion.div className="admin-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={event => { if (event.target === event.currentTarget && !busy) close(); }}>
    <motion.div className="admin-dialog" ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId} initial={{ opacity: 0, y: 18, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12 }}>
      <button className="admin-dialog-close icon-button" type="button" onClick={close} disabled={busy} aria-label="Закрыть окно"><X size={20} /></button>
      <span className="eyebrow">LUMINA · АДМИНИСТРИРОВАНИЕ</span><h2 id={titleId}>{title}</h2><p id={descriptionId} className="admin-dialog-description">{subtitle}</p>{children}
    </motion.div>
  </motion.div>, document.body);
}

function EmptyRows({ children }: { children: ReactNode }) {
  return <div className="admin-empty"><Search size={28} /><strong>Здесь пока пусто</strong><p>{children}</p></div>;
}

function Pagination({ page, setPage, total }: { page: number; setPage: (value: number) => void; total: number }) {
  const count = Math.max(1, Math.ceil(total / perPage));
  return <div className="admin-pagination"><span>{total ? `${(page - 1) * perPage + 1}–${Math.min(page * perPage, total)} из ${total}` : '0 записей'}</span><div><button className="icon-button" aria-label="Предыдущая страница" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={17} /></button><span>{page} / {count}</span><button className="icon-button" aria-label="Следующая страница" disabled={page >= count} onClick={() => setPage(page + 1)}><ChevronRight size={17} /></button></div></div>;
}

export default function Admin() {
  const user = useAuthStore(state => state.user);
  const [params,setParams]=useSearchParams();
  const requestedTab=params.get('tab');
  const owner = user?.role === 'superadmin';
  const tab:Tab=owner ? 'users' : tabs.some(item=>item.id===requestedTab)?requestedTab as Tab:'overview';
  const setTab=(value:Tab)=>setParams(value==='overview'?{}:{tab:value});
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [learning, setLearning] = useState<LearningRecord[]>([]);
  const [audit, setAudit] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [denied, setDenied] = useState(false);
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [progressFilter, setProgressFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [formError, setFormError] = useState('');
  const [userForm, setUserForm] = useState<UserDraft>({ name: '', email: '', password: '', role: 'student' });
  const [password, setPassword] = useState('');
  const mounted = useRef(true);

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const reload = useCallback(async () => {
    if (!isAdministrator(user?.role)) { setLoading(false); return; }
    setLoading(true); setLoadError('');
    const results = await Promise.allSettled([
      owner ? Promise.resolve({stats:null}) : api<{ stats: AdminStats }>('/admin/overview'), api<{ users: AdminUser[] }>('/admin/users'),
      owner ? Promise.resolve({enrollments:[]}) : api<{ enrollments: LearningRecord[] }>('/admin/learning'), owner ? Promise.resolve({events:[]}) : api<{ events: AuditEvent[] }>('/admin/audit'),
    ]);
    if (!mounted.current) return;
    const failures = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected');
    if (failures.some(result => isDenied(result.reason))) { setDenied(true); setLoading(false); return; }
    const [overview, accounts, enrollments, events] = results;
    if (overview.status === 'fulfilled') setStats(overview.value.stats);
    if (accounts.status === 'fulfilled') setUsers(accounts.value.users);
    if (enrollments.status === 'fulfilled') setLearning(enrollments.value.enrollments);
    if (events.status === 'fulfilled') setAudit(events.value.events);
    if (failures.length) setLoadError(`Часть данных не загрузилась. ${messageFrom(failures[0].reason)}`);
    setLoading(false);
  }, [user?.role,owner]);

  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => { setSearch(''); }, [tab]);
  useEffect(() => { setPage(1); }, [tab, search, roleFilter, statusFilter, progressFilter]);
  useEffect(() => { if (!notice) return; const timer = window.setTimeout(() => setNotice(''), 5500); return () => window.clearTimeout(timer); }, [notice]);
  const closeDialog = useCallback(() => { setDialog(null); setFormError(''); setPassword(''); setUserForm({ name: '', email: '', password: '', role: 'student' }); }, []);

  const needle = search.trim().toLocaleLowerCase();
  const filteredUsers = useMemo(() => users.filter(item => `${item.name} ${item.email}`.toLocaleLowerCase().includes(needle) && (roleFilter === 'all' || item.role === roleFilter) && (statusFilter === 'all' || (item.disabled ? 'disabled' : 'active') === statusFilter)), [users, needle, roleFilter, statusFilter]);
  const filteredLearning = useMemo(() => learning.filter(item => `${item.studentName} ${item.courseTitle}`.toLocaleLowerCase().includes(needle) && (progressFilter === 'all' || (item.progress >= 100 ? 'complete' : 'active') === progressFilter)), [learning, needle, progressFilter]);
  const filteredAudit = useMemo(() => audit.filter(item => `${item.actorName ?? ''} ${actionLabels[item.action] ?? item.action} ${item.action} ${item.targetId ?? ''}`.toLocaleLowerCase().includes(needle)), [audit, needle]);
  const availableRoles=Object.entries(roles).filter(([role])=>canAssignRole(user?.role||'',role));
  const canEdit=(target:AdminUser)=>!!user&&user.id!==target.id&&canManageAccount(user.role,target.role);
  const protectedReason=(target:AdminUser)=>target.id===user?.id?'Настройки своего аккаунта доступны в профиле':target.role==='superadmin'?'Аккаунт владельца защищён':'Управление администраторами доступно только суперадминистратору';
  const selectedRows = tab === 'users' ? filteredUsers : tab === 'learning' ? filteredLearning : filteredAudit;
  const safePage = Math.min(page, Math.max(1, Math.ceil(selectedRows.length / perPage)));
  const start = (safePage - 1) * perPage;

  function openUser(item?: AdminUser) { setUserForm({ name: item?.name ?? '', email: item?.email ?? '', password: '', role: item?.role ?? 'student' }); setFormError(''); setDialog({ kind: 'user', user: item }); }
  function openAction(value: Dialog) { setFormError(''); setPassword(''); setDialog(value); }
  async function mutate(path: string, options: RequestInit, success: string) {
    setBusy(true); setFormError('');
    let saved = false;
    try {
      await api(path, options);
      saved = true;
      if (!mounted.current) return;
      closeDialog(); setNotice(success);
      await reload();
    } catch (error) {
      if (!mounted.current) return;
      if (isDenied(error)) setDenied(true);
      if (!saved && dialog) setFormError(messageFrom(error)); else setLoadError(`Изменение сохранено, но обновить данные не удалось. ${messageFrom(error)}`);
    } finally { if (mounted.current) setBusy(false); }
  }
  function submitUser(event: FormEvent) {
    event.preventDefault();
    if (dialog?.kind !== 'user') return;
    if (!user || !canAssignRole(user.role,userForm.role) || (dialog.user && !canEdit(dialog.user))) { setFormError('Недостаточно прав для изменения этого аккаунта.'); return; }
    if (!owner && (userForm.name.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(userForm.email.trim()) || (!dialog.user && userForm.password.length < 10))) { setFormError('Укажите имя, корректный email и пароль от 10 символов.'); return; }
    const body = owner ? { role: userForm.role } : { name: userForm.name.trim(), email: userForm.email.trim(), role: userForm.role, ...(!dialog.user ? { password: userForm.password } : {}) };
    void mutate(dialog.user ? `/admin/users/${encodeURIComponent(dialog.user.id)}` : '/admin/users', { method: dialog.user ? 'PATCH' : 'POST', body: JSON.stringify(body) }, dialog.user ? 'Аккаунт обновлён.' : 'Аккаунт создан. Пользователь может войти с указанным паролем.');
  }
  function submitPassword(event: FormEvent) {
    event.preventDefault(); if (dialog?.kind !== 'password') return;
    if (password.length < 10) { setFormError('Новый пароль должен содержать не менее 10 символов.'); return; }
    void mutate(`/admin/users/${encodeURIComponent(dialog.user.id)}/reset-password`, { method: 'POST', body: JSON.stringify({ password }) }, 'Пароль изменён. Предыдущие сессии пользователя завершены.');
  }
  function confirmAction() {
    if (dialog?.kind === 'status') void mutate(`/admin/users/${encodeURIComponent(dialog.user.id)}`, { method: 'PATCH', body: JSON.stringify({ disabled: !dialog.user.disabled }) }, dialog.user.disabled ? 'Аккаунт разблокирован.' : 'Аккаунт заблокирован. Его сессии завершены.');
  }

  if (!user || !isAdministrator(user.role) || denied) return <div className="admin-gate card"><span className="admin-gate-icon"><ShieldCheck size={34} /></span><span className="eyebrow">ДОСТУП К УПРАВЛЕНИЮ</span><h1>Нужны права администратора</h1><p>Войдите в действующий административный аккаунт. Роль и доступ к данным проверяет сервер.</p><Link className="button button-primary" to="/auth">Войти в аккаунт<ArrowRight size={16} /></Link><Link className="admin-subtle-link" to="/catalog">Вернуться к дисциплинам</Link></div>;

  const summary = stats ? [
    { label: 'Пользователей', value: stats.users, icon: Users, color: 'purple', detail: `${countLabel(stats.students,['студент','студента','студентов'])} · ${countLabel(stats.teachers,['преподаватель','преподавателя','преподавателей'])}` },
    { label: 'Дисциплин', value: stats.courses, icon: BookOpen, color: 'green', detail: 'Всего на платформе' },
    { label: 'Записей на обучение', value: stats.enrollments, icon: GraduationCap, color: 'orange', detail: 'Связи студентов и дисциплин' },
    { label: 'Пройденных уроков', value: stats.completedLessons, icon: Check, color: 'blue', detail: 'Сохранённый прогресс обучения' },
  ] : [];
  const tabName = tabs.find(item => item.id === tab)?.label;
  return <motion.div className="admin-page" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
    <div className="page-heading admin-heading"><div><span className="eyebrow">УПРАВЛЕНИЕ ОБРАЗОВАТЕЛЬНОЙ ПЛАТФОРМОЙ</span><h1>{owner ? 'Кабинет суперадминистратора' : 'Кабинет администратора'}</h1><p>{owner ? 'Назначайте и снимайте администраторов и преподавателей, блокируйте и разблокируйте пользователей.' : 'Управляйте доступом студентов и преподавателей.'}</p></div><button className="button button-secondary" onClick={() => void reload()} disabled={loading || busy}><RefreshCw size={16} className={loading ? 'admin-spin' : ''} />Обновить</button></div>
    <AnimatePresence>{notice && <motion.div className="admin-alert admin-success" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} role="status"><Check size={18} /><span>{notice}</span><button className="icon-button" onClick={() => setNotice('')} aria-label="Скрыть уведомление"><X size={16} /></button></motion.div>}</AnimatePresence>
    {loadError && <div className="admin-alert admin-error" role="alert"><CircleAlert size={18} /><span>{loadError}</span><button type="button" onClick={() => void reload()}>Повторить</button></div>}
    <div className="admin-tabs" role="tablist" aria-label="Разделы администрирования">{tabs.filter(item => !owner || item.id === 'users').map(item => <button key={item.id} type="button" id={`admin-tab-${item.id}`} role="tab" aria-selected={tab === item.id} aria-controls={`admin-panel-${item.id}`} className={tab === item.id ? 'active' : ''} onClick={() => { setTab(item.id); setSearch(''); }}><item.icon size={17} />{item.label}{item.id === 'users' && users.length > 0 && <span>{users.length}</span>}</button>)}</div>
    <section role="tabpanel" id={`admin-panel-${tab}`} aria-labelledby={`admin-tab-${tab}`} aria-busy={loading} className="admin-panel">
      {loading && !stats && <div className="admin-loading card" role="status"><LoaderCircle className="admin-spin" size={28} /><strong>Получаем данные платформы</strong><p>{owner ? 'Загружаем пользователей.' : 'Загружаем аккаунты и учебную статистику.'}</p></div>}
      {tab === 'overview' && <>
        <div className="admin-quick-actions"><button className="button button-primary" onClick={() => openUser()}><Plus size={18}/>Создать аккаунт</button><button className="button button-secondary" onClick={() => setTab('learning')}><GraduationCap size={18}/>Проверить успеваемость</button></div><div className="admin-summary">{summary.map(item => <motion.div className="card admin-stat" key={item.label} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}><span className={`admin-stat-icon ${item.color}`}><item.icon size={21} /></span><span className="admin-stat-label">{item.label}</span><strong>{item.value.toLocaleString('ru-KZ')}</strong><small>{item.detail}</small></motion.div>)}</div>
        {stats && <div className="admin-overview-grid">
        <section className="card admin-section"><div className="admin-section-heading"><div><span className="eyebrow">ЖУРНАЛ ПЛАТФОРМЫ</span><h2>Последние действия</h2></div><Activity size={20} className="admin-heading-icon" /></div><div className="admin-timeline">{audit.slice(0, 5).map(event => <div className="admin-timeline-event" key={event.id}><span className="admin-timeline-dot" /><div><strong>{actionLabels[event.action] ?? event.action}</strong><p>{event.actorName || 'Система'}</p><time dateTime={event.createdAt}>{dateTime(event.createdAt)}</time></div></div>)}{!audit.length && <EmptyRows>Действия администратора появятся здесь после изменений.</EmptyRows>}</div><button className="admin-text-button" onClick={() => setTab('audit')}>Открыть журнал<ArrowRight size={15} /></button></section></div>}
      </>}
      {tab !== 'overview' && <section className="card admin-data-card"><div className="admin-data-heading"><div><h2>{tabName}</h2><p>{tab === 'users' ? 'Управляйте доступом и назначайте преподавателей.' : tab === 'learning' ? 'Фактический прогресс студентов по записанным дисциплинам.' : 'История изменений аккаунтов и учебных материалов.'}</p></div>{tab === 'users' && !owner && <button className="button button-primary" onClick={() => openUser()}><Plus size={16} />Создать аккаунт</button>}</div>
        {tab==='users'&&<p className="admin-access-note">{user.role==='superadmin'?'Вы — владелец платформы. Только вы можете назначать и снимать администраторов.':'Вы управляете аккаунтами студентов и преподавателей. Административные аккаунты доступны только для просмотра.'}</p>}<div className="admin-toolbar"><label className="admin-search"><Search size={17} /><input aria-label={`Поиск: ${tabName}`} placeholder={tab === 'users' ? 'Имя или email' : tab === 'learning' ? 'Студент или дисциплина' : 'Действие или пользователь'} value={search} onChange={event => setSearch(event.target.value)} />{search && <button type="button" className="icon-button" onClick={() => setSearch('')} aria-label="Очистить поиск"><X size={15} /></button>}</label>
        {tab === 'users' && <><select className="admin-select" aria-label="Фильтр по роли" value={roleFilter} onChange={event => setRoleFilter(event.target.value)}><option value="all">Все роли</option>{Object.entries(roles).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select><select className="admin-select" aria-label="Фильтр по статусу аккаунта" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="all">Все статусы</option><option value="active">Активные</option><option value="disabled">Заблокированные</option></select></>}
        {tab === 'learning' && <select className="admin-select" aria-label="Прогресс обучения" value={progressFilter} onChange={event => setProgressFilter(event.target.value)}><option value="all">Весь прогресс</option><option value="active">В процессе</option><option value="complete">Завершено</option></select>}
        <span className="admin-result-count">Найдено: {selectedRows.length}</span></div>
        {tab === 'users' && (filteredUsers.length ? <div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Пользователь</th><th>Роль</th><th>Статус</th><th>Действия</th></tr></thead><tbody>{filteredUsers.slice(start, start + perPage).map(item => <tr key={item.id}><td><div className="admin-person"><span className={`admin-avatar ${item.role}`}>{initials(item.name)}</span><span><strong>{item.name}{item.id === user.id && <small className="admin-you">Вы</small>}</strong><small>{item.email}</small></span></div></td><td><span className={`admin-badge role-${item.role}`}>{roles[item.role]}</span></td><td><span className={`admin-badge ${item.disabled ? 'disabled' : 'active'}`}><i />{item.disabled ? 'Заблокирован' : 'Активен'}</span></td><td><div className="admin-row-actions"><button className="icon-button" disabled={!canEdit(item)} onClick={() => openUser(item)} aria-label={`Изменить роль ${item.name}`} title={canEdit(item)?'Изменить роль':protectedReason(item)}><Pencil size={16} /></button>{!owner && <button className="icon-button" disabled={!canEdit(item)} onClick={() => openAction({ kind: 'password', user: item })} aria-label={`Сбросить пароль ${item.name}`} title={canEdit(item)?'Сбросить пароль':protectedReason(item)}><KeyRound size={16} /></button>}<button className={`icon-button ${item.disabled ? 'admin-action-green' : 'admin-action-danger'}`} disabled={!canEdit(item)} onClick={() => openAction({ kind: 'status', user: item })} aria-label={`${item.disabled ? 'Разблокировать' : 'Заблокировать'} ${item.name}`} title={!canEdit(item)?protectedReason(item):item.disabled?'Разблокировать':'Заблокировать'}>{item.disabled ? <UserCheck size={17} /> : <UserRoundX size={17} />}</button></div></td></tr>)}</tbody></table></div> : !loading && <EmptyRows>Измените поисковый запрос или фильтры.</EmptyRows>)}
        {tab === 'learning' && (filteredLearning.length ? <div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Студент</th><th>Дисциплина</th><th>Прогресс</th><th>Пройдено</th><th>Последняя активность</th></tr></thead><tbody>{filteredLearning.slice(start, start + perPage).map(item => <tr key={item.id}><td><div className="admin-person"><span className="admin-avatar student">{initials(item.studentName)}</span><strong>{item.studentName}</strong></div></td><td><Link className="admin-cell-link" to={`/course/${item.courseId}`}>{item.courseTitle}</Link></td><td><div className="admin-progress-cell"><span>{Math.round(item.progress)}%{item.progress >= 100 && <Check size={13} />}</span><div className="admin-progress-track" role="progressbar" aria-label={`${item.studentName}: ${item.courseTitle}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(item.progress)}><motion.i initial={{ width: 0 }} animate={{ width: `${Math.max(0, Math.min(100, item.progress))}%` }} /></div></div></td><td><span className="admin-cell-number">{item.completedLessons}<small> / {item.totalLessons} уроков</small></span></td><td><time className="admin-time" dateTime={item.lastActivity ?? undefined}>{dateTime(item.lastActivity)}</time></td></tr>)}</tbody></table></div> : !loading && <EmptyRows>Здесь появятся записи студентов на дисциплины и их сохранённые результаты.</EmptyRows>)}
        {tab === 'audit' && (filteredAudit.length ? <div className="admin-table-scroll"><table className="admin-table admin-audit-table"><thead><tr><th>Действие</th><th>Кто выполнил</th><th>Объект</th><th>Дата и время</th></tr></thead><tbody>{filteredAudit.slice(start, start + perPage).map(item => <tr key={item.id}><td><div className="admin-audit-action"><span><Activity size={16} /></span><strong>{actionLabels[item.action] ?? item.action}</strong></div></td><td><span className="admin-cell-name">{item.actorName || 'Система'}</span></td><td><code className="admin-target" title={item.targetId}>{item.targetId || '—'}</code></td><td><time className="admin-time" dateTime={item.createdAt}>{dateTime(item.createdAt)}</time></td></tr>)}</tbody></table></div> : !loading && <EmptyRows>Подходящих событий нет. Журнал обновляется после действий на сервере.</EmptyRows>)}
        <Pagination page={safePage} setPage={setPage} total={selectedRows.length} />
      </section>}
    </section>
    <div className="admin-footnote"><ShieldCheck size={14} /><span>Данные получены из общей базы платформы. Изменения применяются ко всем устройствам.</span></div>
    <AnimatePresence>{dialog && <AdminModal title={dialog.kind === 'user' ? dialog.user ? owner ? 'Изменить роль' : 'Редактировать аккаунт' : 'Новый аккаунт' : dialog.kind === 'password' ? 'Установить новый пароль' : dialog.user.disabled ? 'Разблокировать аккаунт?' : 'Заблокировать аккаунт?'} subtitle={dialog.kind === 'user' ? dialog.user ? `Изменение роли завершит активные сессии пользователя ${dialog.user.email}.` : 'Пользователь войдёт по email и паролю, которые вы укажете.' : dialog.kind === 'password' ? `Аккаунт: ${dialog.user.email}. Все его активные сессии будут завершены.` : dialog.user.disabled ? `${dialog.user.name} снова сможет войти и продолжить работу.` : `${dialog.user.name} потеряет доступ к платформе. Данные и прогресс сохранятся.`} close={closeDialog} busy={busy}>
      {formError && <div className="admin-alert admin-error" role="alert"><CircleAlert size={17} /><span>{formError}</span></div>}
      {dialog.kind === 'user' && <form className="admin-form" onSubmit={submitUser}>{!owner && <><label>Имя и фамилия<input autoComplete="name" value={userForm.name} onChange={event => setUserForm({ ...userForm, name: event.target.value })} minLength={2} maxLength={100} required placeholder="Например, Айдана Сәрсенова" disabled={busy} /></label><label>Электронная почта<input type="email" autoComplete="email" value={userForm.email} onChange={event => setUserForm({ ...userForm, email: event.target.value })} maxLength={254} required placeholder="aidana@university.kz" disabled={busy} /></label></>}<label>Роль<select value={userForm.role} onChange={event => setUserForm({ ...userForm, role: event.target.value as Role })} disabled={busy || dialog.user?.id === user.id}>{availableRoles.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>{dialog.user?.id === user.id && <p className="admin-form-note">Собственную роль изменить нельзя. Свой пароль можно сменить в профиле.</p>}{!dialog.user && <label>Начальный пароль<input type="password" autoComplete="new-password" value={userForm.password} onChange={event => setUserForm({ ...userForm, password: event.target.value })} minLength={10} maxLength={128} required placeholder="Не менее 10 символов" disabled={busy} /><small>Передайте начальный пароль пользователю лично.</small></label>}<div className="admin-form-actions"><button className="button button-secondary" type="button" onClick={closeDialog} disabled={busy}>Отмена</button><button className="button button-primary" disabled={busy} type="submit">{busy && <LoaderCircle className="admin-spin" size={16} />}{dialog.user ? 'Сохранить изменения' : 'Создать аккаунт'}</button></div></form>}
      {dialog.kind === 'password' && <form className="admin-form" onSubmit={submitPassword}><label>Новый пароль<input type="password" autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} minLength={10} maxLength={128} placeholder="Не менее 10 символов" required disabled={busy} /></label><p className="admin-form-note">Сообщите новый пароль владельцу аккаунта по согласованному с ним каналу.</p><div className="admin-form-actions"><button className="button button-secondary" type="button" onClick={closeDialog} disabled={busy}>Отмена</button><button className="button button-primary" type="submit" disabled={busy}>{busy && <LoaderCircle className="admin-spin" size={16} />}Установить пароль</button></div></form>}
      {dialog.kind === 'status' && <div className="admin-confirm"><span className="admin-confirm-icon"><UserRound size={28} /></span><p>Изменение доступа действует для всех устройств пользователя.</p><div className="admin-form-actions"><button type="button" className="button button-secondary" disabled={busy} onClick={closeDialog}>Отмена</button><button type="button" className={`button ${dialog.kind === 'status' && !dialog.user.disabled ? 'admin-button-danger' : 'button-primary'}`} disabled={busy} onClick={confirmAction}>{busy && <LoaderCircle className="admin-spin" size={16} />}{dialog.user.disabled ? 'Разблокировать' : 'Заблокировать'}</button></div></div>}
    </AdminModal>}</AnimatePresence>
  </motion.div>;
}
