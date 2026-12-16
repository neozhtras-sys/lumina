import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Route, Routes, useLocation, Link, Navigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, BookOpen, Check, GraduationCap, ShieldCheck, X, LoaderCircle, ServerOff, RefreshCw } from 'lucide-react';
import Sidebar from './components/Sidebar';
import Navbar from './components/Navbar';
import Dashboard from './pages/Dashboard';
import Catalog from './pages/Catalog';
import CoursePlayer from './pages/CoursePlayer';
import Auth from './pages/Auth';
import Profile from './pages/Profile';
import Teacher from './pages/Teacher';
import Certificates from './pages/Certificates';
import { useAuthStore } from './store/useAuthStore';
import { useCourseStore } from './store/useCourseStore';
import type { Role } from './types';
import { isAdministrator } from './lib/permissions';
import './server-ui.css';

const Admin = lazy(() => import('./pages/Admin'));
const AdminPage = () => <Suspense fallback={<div className="empty-state" role="status"><LoaderCircle className="spin" size={26}/><p>Загружаем панель управления…</p></div>}><Admin/></Suspense>;

function Protected({roles,children}:{roles?:Role[];children:ReactNode}){
 const user=useAuthStore(s=>s.user);const location=useLocation();
 if(!user)return <Navigate to="/auth" state={{from:location.pathname+location.search}} replace/>;
 if(roles&&!roles.includes(user.role))return <div className="empty-state"><ShieldCheck size={36}/><h1>Недостаточно прав</h1><p>Этот раздел доступен только пользователям с назначенной ролью.</p><Link className="button button-primary" to="/catalog">К дисциплинам <ArrowRight size={16}/></Link></div>;
 return children;
}
function HomePage(){
 const role=useAuthStore(s=>s.user?.role);
 if(isAdministrator(role))return <Navigate to="/admin" replace/>;
 if(role==='teacher')return <Navigate to="/teacher" replace/>;
 return role==='student'?<Dashboard/>:<Navigate to="/catalog" replace/>;
}
function HelpModal({close}:{close:()=>void}){
 useEffect(()=>{const previous=document.activeElement as HTMLElement|null;const focusables=()=>Array.from(document.querySelectorAll<HTMLElement>('.help-modal button, .help-modal a'));focusables()[0]?.focus();const key=(e:KeyboardEvent)=>{if(e.key==='Escape')close();if(e.key==='Tab'){const els=focusables();if(e.shiftKey&&document.activeElement===els[0]){e.preventDefault();els.at(-1)?.focus()}else if(!e.shiftKey&&document.activeElement===els.at(-1)){e.preventDefault();els[0]?.focus()}}};document.addEventListener('keydown',key);const overflow=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.removeEventListener('keydown',key);document.body.style.overflow=overflow;previous?.focus()}},[close]);
 return <motion.div className="modal-backdrop" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} onClick={close}><motion.div className="help-modal card" initial={{y:20,scale:.97}} animate={{y:0,scale:1}} role="dialog" aria-modal="true" aria-labelledby="help-title" onClick={e=>e.stopPropagation()}><button onClick={close} className="icon-button modal-close" aria-label="Закрыть помощь"><X size={21}/></button><span className="help-modal-icon"><GraduationCap size={29}/></span><p className="eyebrow">LUMINA · УЧЕБНАЯ ПЛАТФОРМА</p><h2 id="help-title">Как устроено обучение</h2><p className="muted">Один аккаунт для ваших дисциплин и результатов.</p><div className="help-steps">{[{icon:BookOpen,title:'Выберите дисциплину',text:'В каталоге можно искать материалы по названию, преподавателю и категории.'},{icon:GraduationCap,title:'Запишитесь и изучайте материалы',text:'Войдите в аккаунт студента. Конспекты и завершённые уроки сохраняются на сервере.'},{icon:Check,title:'Пройдите тесты',text:'Ответы проверяет сервер. Для зачёта нужно не менее 70%.'},{icon:ShieldCheck,title:'Работайте со своего устройства',text:'Войдите с того же аккаунта на другом устройстве, подключённом к серверу. Роли назначает администратор.'}].map(({icon:Icon,title,text})=><div key={title}><span><Icon size={19}/></span><div><strong>{title}</strong><p>{text}</p></div></div>)}</div><div className="help-storage-note"><ShieldCheck size={19}/><p>Прогресс и конспекты связаны с вашим аккаунтом. Войдите с другого устройства, чтобы продолжить обучение. При потере доступа обратитесь к администратору.</p></div><Link to="/catalog" onClick={close} className="button button-primary">Открыть дисциплины <ArrowRight size={17}/></Link></motion.div></motion.div>;
}
export default function App(){
 const [sidebarOpen,setSidebarOpen]=useState(false);const [helpOpen,setHelpOpen]=useState(false);const [ready,setReady]=useState(false);const [bootError,setBootError]=useState('');const [retry,setRetry]=useState(0);const location=useLocation();
 useEffect(()=>{window.scrollTo({top:0});setSidebarOpen(false)},[location.pathname]);
 useEffect(()=>{let active=true;setBootError('');void Promise.all([useAuthStore.getState().initialize(),useCourseStore.getState().fetchCourses()]).then(()=>{if(active)setReady(true)}).catch(error=>{if(active)setBootError(error instanceof Error?error.message:'Сервер недоступен')});return()=>{active=false}},[retry]);
 useEffect(()=>{
   const unauthorized=()=>{useAuthStore.setState({user:null});useCourseStore.setState({courses:[]});void useCourseStore.getState().fetchCourses().catch(()=>undefined)};
   const refresh=()=>{if(document.visibilityState==='visible')void Promise.all([useAuthStore.getState().refresh(),useCourseStore.getState().fetchCourses()]).catch(()=>undefined)};
   window.addEventListener('lumina:unauthorized',unauthorized);window.addEventListener('focus',refresh);const timer=window.setInterval(refresh,30000);
   return()=>{window.removeEventListener('lumina:unauthorized',unauthorized);window.removeEventListener('focus',refresh);window.clearInterval(timer)};
 },[]);
 if(!ready)return <div className="server-bootstrap">{bootError?<><ServerOff size={39}/><h1>Не удалось подключиться к платформе</h1><p>{bootError}</p><p>Проверьте подключение к интернету и попробуйте ещё раз. Если ошибка повторяется, обратитесь к администратору платформы.</p><button className="button button-primary" onClick={()=>setRetry(n=>n+1)}><RefreshCw size={16}/>Повторить подключение</button></>:<><LoaderCircle className="spin" size={32}/><h1>Подключаем учебный кабинет</h1><p>Загружаем дисциплины и проверяем сессию.</p></>}</div>;
 return <><Sidebar open={sidebarOpen} onClose={()=>setSidebarOpen(false)} onHelp={()=>setHelpOpen(true)}/><div className="app-workspace"><Navbar onMenu={()=>setSidebarOpen(true)}/><main id="main-content" className={`main-content ${location.pathname.startsWith('/course/')?'player-main':''}`}><Routes><Route path="/" element={<HomePage/>}/><Route path="/catalog" element={<Catalog/>}/><Route path="/my-learning" element={<Protected roles={['student']}><Catalog myLearning/></Protected>}/><Route path="/course/:courseId" element={<CoursePlayer/>}/><Route path="/profile" element={<Protected><Profile/></Protected>}/><Route path="/auth" element={<Auth/>}/><Route path="/teacher" element={<Protected roles={['teacher']}><Teacher/></Protected>}/><Route path="/admin" element={<Protected roles={['admin','superadmin']}><AdminPage/></Protected>}/><Route path="/certificates" element={<Protected roles={['student']}><Certificates/></Protected>}/><Route path="*" element={<div className="empty-state"><BookOpen size={32}/><h1>Страница не найдена</h1><p>Проверьте адрес или откройте каталог дисциплин.</p><Link className="button button-primary" to="/catalog">В каталог <ArrowRight size={16}/></Link></div>}/></Routes></main></div><AnimatePresence>{helpOpen&&<HelpModal close={()=>setHelpOpen(false)}/>}</AnimatePresence></>;
}
