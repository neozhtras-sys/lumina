import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Check, GraduationCap, ListChecks, Play, CalendarDays } from 'lucide-react';
import { motion } from 'framer-motion';
import { useAuthStore } from '../store/useAuthStore';
import { useCourseStore } from '../store/useCourseStore';
import { getCourseProgress, getLessons, getResumeLesson, courseEntryHref } from '../lib/course';
import ProgressBar from '../components/ProgressBar';
import CourseCard from '../components/CourseCard';
import { lessonsLabel } from '../lib/format';

export default function Dashboard() {
  const user=useAuthStore(s=>s.user);const courses=useCourseStore(s=>s.courses);
  const enrolled=courses.filter(c=>user?.enrolledCourses.includes(c.id));
  const active=enrolled.filter(c=>getCourseProgress(c,user)<100);
  const current=active.find(c=>c.id===user?.lastLesson?.courseId)||active[0];
  const completed=enrolled.filter(c=>getCourseProgress(c,user)===100).length;
  const learned=enrolled.flatMap(getLessons).filter(l=>user?.completedLessons.includes(l.id));
  const tests=active.flatMap(c=>getLessons(c).filter(l=>l.type==='quiz'&&!user?.completedLessons.includes(l.id)).map(l=>({course:c,lesson:l}))).slice(0,3);
  const now=new Date();
  const recent=Object.entries(user?.activity||{}).filter(([date])=>{const age=(now.getTime()-new Date(`${date}T00:00:00`).getTime())/86400000;return age>=0&&age<7}).reduce((n,[,count])=>n+count,0);
  const recommendation=courses.filter(c=>!user?.enrolledCourses.includes(c.id)).slice(0,3);
  return <motion.div initial={{opacity:0}} animate={{opacity:1}} className="dashboard-page">
    <div className="page-heading"><div><span className="eyebrow">ЛИЧНЫЙ КАБИНЕТ</span><h1>Здравствуйте, {user?.name.split(' ')[0]}</h1><p>{active.length?'Продолжите с того места, где остановились.':'Выберите дисциплину и начните обучение.'}</p></div><span className="today-date"><CalendarDays size={18}/>{now.toLocaleDateString('ru-RU',{day:'numeric',month:'long'})}</span></div>
    <section className="study-summary" aria-label="Статистика обучения">{[{label:'Изучаю дисциплин',value:active.length,icon:BookOpen},{label:'Уроков пройдено',value:learned.length,icon:Check},{label:'Дисциплин завершено',value:completed,icon:GraduationCap}].map(({label,value,icon:Icon})=><div key={label}><span className="summary-icon"><Icon size={23}/></span><div><strong>{value}</strong><span>{label}</span></div></div>)}</section>
    <div className="study-home-grid"><div>
      <section className="resume-panel">
        <div className="section-heading"><span className="eyebrow">{current?'СЛЕДУЮЩИЙ ШАГ':'НАЧАЛО ОБУЧЕНИЯ'}</span>{current&&<span className="resume-status"><span/>В процессе</span>}</div>
        {current?<><h2>{current.title}</h2><p className="resume-lesson"><Play size={18}/> {getResumeLesson(current,user)?.title||'Материалы дисциплины'}</p><div className="resume-progress"><ProgressBar value={getCourseProgress(current,user)}/><span>{getCourseProgress(current,user)}%</span></div><div className="resume-foot"><span>{getLessons(current).filter(l=>user?.completedLessons.includes(l.id)).length} из {getLessons(current).length} уроков пройдено</span><Link to={courseEntryHref(current,user)} className="button button-primary">Продолжить <ArrowRight size={19}/></Link></div></>:<><h2>{enrolled.length?'Вы завершили все дисциплины':'С чего хотите начать?'}</h2><p>В каталоге — объектно-ориентированное программирование, разработка приложений, базы данных и алгоритмы.</p><Link to="/catalog" className="button button-primary">Выбрать дисциплину<ArrowRight size={19}/></Link></>}
      </section>
      <section className="home-courses"><div className="section-heading"><div><h2>{enrolled.length?'Мои дисциплины':'Дисциплины для начала'}</h2><p className="section-description">{enrolled.length?'Ваши материалы и сохранённые результаты.':'Откройте программу и выберите подходящую дисциплину.'}</p></div><Link className="text-link" to={enrolled.length?'/my-learning':'/catalog'}>Все дисциплины<ArrowRight size={17}/></Link></div><div className="course-grid dashboard-course-grid">{(enrolled.length?enrolled.slice(0,4):recommendation.slice(0,2)).map((course,i)=><CourseCard course={course} index={i} key={course.id}/>)}</div></section>
    </div><aside className="study-home-aside">
      <section className="home-tests card"><div className="section-heading"><h2>Проверка знаний</h2><ListChecks size={22}/></div>{tests.length?<><p>Непройденные тесты по вашим дисциплинам.</p>{tests.map(({course,lesson})=><Link className="next-test" key={lesson.id} to={`/course/${course.id}?lesson=${lesson.id}`}><span className="test-icon"><ListChecks size={21}/></span><span><strong>{lesson.title}</strong><small>{course.title}</small></span><ArrowRight size={18}/></Link>)}</>:<div className="home-test-empty"><ListChecks size={30}/><strong>Непройденных тестов нет</strong><p>{active.length?'Продолжайте изучение материалов.':'Тесты появятся после записи на дисциплину.'}</p></div>}</section>
      <section className="home-week"><span className="eyebrow">ЗА ПОСЛЕДНИЕ 7 ДНЕЙ</span><strong>{recent}<span>{lessonsLabel(recent).split(' ').slice(1).join(' ')} пройдено</span></strong><p>Завершайте материалы и проходите тесты — прогресс сохраняется в вашем аккаунте.</p><Link to="/profile" className="text-link">Открыть профиль<ArrowRight size={17}/></Link></section>
    </aside></div>
  </motion.div>;
}
