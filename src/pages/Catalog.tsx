import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Search, SlidersHorizontal, X, BookOpen, Compass } from 'lucide-react';
import { useCourseStore } from '../store/useCourseStore';
import { useAuthStore } from '../store/useAuthStore';
import { getCourseProgress, getLessons } from '../lib/course';
import CourseCard from '../components/CourseCard';
import { coursesLabel } from '../lib/format';

export default function Catalog({myLearning=false}:{myLearning?:boolean}){
 const courses=useCourseStore(s=>s.courses);const user=useAuthStore(s=>s.user);const [params,setParams]=useSearchParams();
 const query=params.get('q')||'';const category=params.get('category')||'Все дисциплины';
 const [sort,setSort]=useState('curriculum');const [status,setStatus]=useState('all');const [level,setLevel]=useState('all');const [filtersOpen,setFiltersOpen]=useState(false);
 const categories=['Все дисциплины',...new Set((myLearning?courses.filter(c=>user?.enrolledCourses.includes(c.id)):courses).map(c=>c.category))];
 const base=myLearning?courses.filter(c=>user?.enrolledCourses.includes(c.id)):courses;
 const filtered=useMemo(()=>base.filter(c=>(category==='Все дисциплины'||c.category===category)&&`${c.title} ${c.description} ${c.author}`.toLocaleLowerCase('ru').includes(query.toLocaleLowerCase('ru'))&&(level==='all'||c.level===level)&&(status==='all'||(status==='completed'?getCourseProgress(c,user)===100:getCourseProgress(c,user)<100))).sort((a,b)=>sort==='title'?a.title.localeCompare(b.title,'ru'):sort==='lessons'?getLessons(b).length-getLessons(a).length:0),[base,category,query,level,status,sort,user]);
 const change=(key:string,value:string)=>{const p=new URLSearchParams(params);if(value)p.set(key,value);else p.delete(key);setParams(p,{replace:true})};
 const reset=()=>{setParams({});setStatus('all');setLevel('all')};
 return <div className="catalog-page"><div className="page-heading"><div><div className="eyebrow">{myLearning?'УЧЕБНЫЙ ПРОГРЕСС':'ПРОГРАММА ПОДГОТОВКИ · IT'}</div><h1>{myLearning?'Мои дисциплины':'Каталог дисциплин'}<span className="heading-dot">.</span></h1><p>{myLearning?'Выбранные дисциплины, завершённые уроки и результаты тестов.':'Выберите дисциплину, изучите программу и начните обучение.'}</p></div><span className="catalog-count"><BookOpen size={17}/>{coursesLabel(base.length)}</span></div>
 <div className="catalog-controls"><div className="catalog-search"><Search size={18}/><input placeholder="Дисциплина, тема или преподаватель" value={query} onChange={e=>change('q',e.target.value)} aria-label="Поиск в каталоге"/>{query&&<button className="icon-button" onClick={()=>change('q','')} aria-label="Очистить поиск"><X size={16}/></button>}</div><button className={`button button-secondary filter-toggle ${filtersOpen?'filter-active':''}`} onClick={()=>setFiltersOpen(!filtersOpen)}><SlidersHorizontal size={16}/>Фильтры{level!=='all'&&<i/>}</button><select className="sort-select" value={sort} onChange={e=>setSort(e.target.value)} aria-label="Сортировать дисциплины"><option value="curriculum">По учебному плану</option><option value="lessons">По числу уроков</option><option value="title">По названию</option></select></div>
 {filtersOpen&&<div className="expanded-filters"><label>Уровень <select value={level} onChange={e=>setLevel(e.target.value)}><option value="all">Любой уровень</option>{[...new Set(base.map(c=>c.level))].map(l=><option key={l}>{l}</option>)}</select></label><button className="text-link" onClick={reset}>Сбросить фильтры</button></div>}
 <div className="catalog-filter-row"><div className="category-tabs">{categories.map(c=><button key={c} className={category===c?'selected':''} onClick={()=>change('category',c==='Все дисциплины'?'':c)}>{c}</button>)}</div>{myLearning&&<select className="sort-select" value={status} onChange={e=>setStatus(e.target.value)} aria-label="Статус дисциплины"><option value="all">Все статусы</option><option value="active">В процессе</option><option value="completed">Завершённые</option></select>}</div>
 <div className="catalog-results-label">{query?`Результаты по запросу «${query}»`:'Учебные дисциплины'}<span>{coursesLabel(filtered.length)}</span></div>
 {filtered.length?<div className="course-grid catalog-course-grid">{filtered.map((c,i)=><CourseCard key={c.id} course={c} index={i}/>)}</div>:<div className="empty-state"><span className="empty-icon"><Compass size={32}/></span><h2>{myLearning&&base.length===0?'Вы пока не выбрали дисциплины':'Ничего не нашлось'}</h2><p>{myLearning&&base.length===0?'Откройте дисциплину в каталоге и нажмите «Записаться».':'Попробуйте другой запрос или выберите все дисциплины.'}</p>{myLearning&&base.length===0?<Link to={user?'/catalog':'/auth'} className="button button-primary">{user?'Открыть каталог':'Войти в аккаунт'}<ArrowRight size={16}/></Link>:<button className="button button-primary" onClick={reset}>Сбросить поиск</button>}</div>}
 </div>
}
