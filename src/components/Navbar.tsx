import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, Menu, Moon, Search, Sun, LogOut, ShieldCheck, UserRound } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { isAdministrator } from '../lib/permissions';
import { useCourseStore } from '../store/useCourseStore';

const labels:Record<string,string>={'/':'Обзор обучения','/catalog':'Каталог дисциплин','/my-learning':'Мои дисциплины','/profile':'Настройки профиля','/certificates':'Сертификаты','/teacher':'Редактор дисциплин','/admin':'Управление платформой','/auth':'Вход в аккаунт'};
export default function Navbar({onMenu}:{onMenu:()=>void}) {
  const user=useAuthStore(s=>s.user);const logout=useAuthStore(s=>s.logout);const location=useLocation();const navigate=useNavigate();
  const [open,setOpen]=useState(false);const [query,setQuery]=useState('');const [error,setError]=useState('');const [busy,setBusy]=useState(false);
  const [dark,setDark]=useState(()=>localStorage.getItem('lumina-theme')==='dark');const input=useRef<HTMLInputElement>(null);const popover=useRef<HTMLDivElement>(null);
  useEffect(()=>{document.documentElement.classList.toggle('dark',dark);localStorage.setItem('lumina-theme',dark?'dark':'light')},[dark]);
  useEffect(()=>{const handler=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key==='k'){e.preventDefault();input.current?.focus()}if(e.key==='Escape')setOpen(false)};document.addEventListener('keydown',handler);return()=>document.removeEventListener('keydown',handler)},[]);
  useEffect(()=>{const close=(e:MouseEvent)=>{if(popover.current&&!popover.current.contains(e.target as Node))setOpen(false)};document.addEventListener('mousedown',close);return()=>document.removeEventListener('mousedown',close)},[]);
  useEffect(()=>{setOpen(false)},[location.pathname]);
  async function exit(){setBusy(true);setError('');try{await logout();useCourseStore.setState({courses:[]});navigate('/auth');await useCourseStore.getState().fetchCourses()}catch(err){setError(err instanceof Error?err.message:'Не удалось выйти. Повторите запрос.')}finally{setBusy(false)}}
  const role=user?.role==='superadmin'?'Суперадминистратор':isAdministrator(user?.role)?'Администратор':user?.role==='teacher'?'Преподаватель':'Студент';
  return <header className="app-navbar">
    <div className="navbar-breadcrumb"><button className="icon-button mobile-menu" aria-label="Открыть меню" onClick={onMenu}><Menu size={23}/></button><strong>{location.pathname.startsWith('/course/')?'Учебное пространство':labels[location.pathname]||'Lumina'}</strong></div>
    <div className="navbar-actions">
      <form className="navbar-search" onSubmit={e=>{e.preventDefault();navigate(`/catalog?q=${encodeURIComponent(query.trim())}`);setQuery('')}}><Search size={19}/><input ref={input} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Найти дисциплину" aria-label="Поиск дисциплин"/><kbd>Ctrl K</kbd></form>
      <button className="icon-button theme-button" onClick={()=>setDark(!dark)} aria-label={dark?'Включить светлую тему':'Включить тёмную тему'}>{dark?<Sun size={21}/>:<Moon size={21}/>}</button>
      {user?<div className="navbar-popovers" ref={popover}><button className="role-button" onClick={()=>setOpen(!open)} aria-label="Меню аккаунта" aria-expanded={open}><span className="top-avatar">{user.avatar}</span><span className="top-account-copy"><strong>{user.name.split(' ')[0]}</strong><small>{role}</small></span><ChevronDown size={16}/></button>
        {open&&<div className="navbar-dropdown role-dropdown"><p className="eyebrow">{user.name}</p><Link className="account-menu-link" to="/profile"><UserRound size={19}/>Настройки профиля</Link>{isAdministrator(user.role)&&<Link className="account-menu-link" to="/admin"><ShieldCheck size={19}/>Управление платформой</Link>}<button onClick={()=>void exit()} disabled={busy}><LogOut size={19}/><strong>{busy?'Выходим…':'Выйти из аккаунта'}</strong></button>{error&&<p className="account-alert error" role="alert">{error}</p>}</div>}
      </div>:<Link className="button button-primary" to="/auth">Войти</Link>}
    </div>
  </header>;
}
