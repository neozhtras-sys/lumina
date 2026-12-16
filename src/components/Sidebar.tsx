import { Link, useLocation } from 'react-router-dom';
import { LayoutDashboard, BookOpen, Award, CircleHelp, ArrowUpRight, X, Presentation, GraduationCap, ShieldCheck, Users, ClipboardList, UserRound } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { isAdministrator } from '../lib/permissions';

export default function Sidebar({ open, onClose, onHelp }: { open: boolean; onClose:()=>void; onHelp:()=>void }) {
  const user = useAuthStore(s=>s.user);
  const location = useLocation();
  const admin = isAdministrator(user?.role);
  const teacher = user?.role === 'teacher';
  const links = user?.role === 'superadmin' ? [{to:'/admin',label:'Пользователи и роли',icon:Users}] : admin ? [
    {to:'/admin',label:'Обзор платформы',icon:LayoutDashboard},
    {to:'/admin?tab=users',label:'Пользователи',icon:Users},
    {to:'/admin?tab=learning',label:'Успеваемость',icon:GraduationCap},
    {to:'/admin?tab=audit',label:'Журнал действий',icon:ClipboardList},
  ] : teacher ? [
    {to:'/teacher',label:'Мои дисциплины',icon:Presentation},
    {to:'/catalog',label:'Каталог',icon:BookOpen},
  ] : [
    ...(user ? [{to:'/',label:'Обзор обучения',icon:LayoutDashboard},{to:'/my-learning',label:'Мои дисциплины',icon:GraduationCap}] : []),
    {to:'/catalog',label:'Каталог дисциплин',icon:BookOpen},
    ...(user ? [{to:'/certificates',label:'Сертификаты',icon:Award}] : []),
  ];
  const role = user?.role === 'superadmin' ? 'Суперадминистратор' : admin ? 'Администратор' : teacher ? 'Преподаватель' : user ? 'Студент' : 'Гостевой доступ';
  return <>
    <a className="skip-link" href="#main-content">Перейти к содержимому</a>
    <button className={`sidebar-scrim ${open?'visible':''}`} onClick={onClose} aria-label="Закрыть меню" tabIndex={open?0:-1}/>
    <aside className={`app-sidebar ${open?'sidebar-open':''}`}>
      <Link to="/" className="brand" onClick={onClose}><span className="brand-mark"><GraduationCap size={25}/></span>lumina<span className="brand-dot">/</span></Link>
      <button className="sidebar-close icon-button" onClick={onClose} aria-label="Закрыть меню"><X size={22}/></button>
      <div className="workspace-label"><span className="workspace-icon">IT</span><div><strong>Учебная платформа</strong><span>{role}</span></div></div>
      <p className="nav-section-label">{admin?'УПРАВЛЕНИЕ':teacher?'ПРЕПОДАВАНИЕ':'ОБУЧЕНИЕ'}</p>
      <nav aria-label="Основная навигация">{links.map(({to,label,icon:Icon})=>{
        const url = new URL(to, 'http://local');
        const active = location.pathname === url.pathname && (url.pathname !== '/admin' || (new URLSearchParams(location.search).get('tab') || 'overview') === (url.searchParams.get('tab') || 'overview'));
        return <Link key={to} to={to} onClick={onClose} aria-current={active?'page':undefined} className={`nav-item ${active?'active':''}`}><Icon size={21}/><span>{label}</span>{to==='/my-learning'&&<span className="nav-count">{user?.enrolledCourses.length??0}</span>}</Link>;
      })}</nav>
      <div className="sidebar-bottom">
        <button className="sidebar-help" onClick={onHelp}><CircleHelp size={20}/><span>Помощь по платформе</span><ArrowUpRight size={16}/></button>
        <Link to={user?'/profile':'/auth'} className="sidebar-user" onClick={onClose}><span className="user-avatar">{user?.avatar||<UserRound size={20}/>}</span><div><strong>{user?.name||'Войти в аккаунт'}</strong><span>{role}</span></div>{admin?<ShieldCheck size={18}/>:<ArrowUpRight size={18}/>}</Link>
      </div>
    </aside>
  </>;
}
