import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Clock3, Braces, Database, Smartphone, Globe, GitBranch, Check } from 'lucide-react';
import { motion } from 'framer-motion';
import type { Course } from '../types';
import { useAuthStore } from '../store/useAuthStore';
import { getCourseProgress, getLessons, courseEntryHref } from '../lib/course';
import ProgressBar from './ProgressBar';
import { lessonsLabel } from '../lib/format';

const subjects:Record<string,{code:string;icon:typeof Braces;tone:string}>={design:{code:'OOP',icon:Braces,tone:'green'},react:{code:'JAVA',icon:GitBranch,tone:'blue'},brand:{code:'MOBILE',icon:Smartphone,tone:'orange'},python:{code:'SQL',icon:Database,tone:'blue'},marketing:{code:'WEB',icon:Globe,tone:'orange'},code:{code:'CS',icon:Braces,tone:'green'}};
export default function CourseCard({ course, index = 0 }: { course: Course; index?: number }) {
  const user=useAuthStore(s=>s.user);const enrolled=user?.enrolledCourses.includes(course.id);const progress=getCourseProgress(course,user);
  const subject=subjects[course.thumbnail]||subjects.code;const Icon=subject.icon;
  const href=courseEntryHref(course,user);
  return <motion.article className={`course-card subject-${subject.tone}`} initial={{opacity:0,y:12}} animate={{opacity:1,y:0}} transition={{delay:Math.min(index,5)*.04,duration:.25}}>
    <div className="course-sheet-head"><span className="subject-icon"><Icon size={27}/></span><span className="subject-code">{subject.code}</span><span className="course-level">{course.level}</span></div>
    <div className="course-card-body"><span className="course-category">{course.category}</span><Link to={href} className="course-title">{course.title}</Link><p className="course-description">{course.description}</p>
      <div className="course-author"><span className="mini-avatar">{course.author.split(' ').map(n=>n[0]).slice(0,2).join('')}</span><span>{course.author}</span></div>
      <div className="course-card-bottom"><span><BookOpen size={16}/>{lessonsLabel(getLessons(course).length)}</span><span><Clock3 size={16}/>{course.duration}</span></div>
      {enrolled&&<div className="course-progress"><div><span>{progress===100?'Завершено':progress?'Пройдено':'Ещё не начато'}</span><strong>{progress}%</strong></div><ProgressBar value={progress}/></div>}
      <Link className={`course-open ${enrolled?'enrolled':''}`} to={href}>{enrolled?(progress===100?'Повторить материалы':progress?'Продолжить обучение':'Начать обучение'):'Открыть дисциплину'}{progress===100&&enrolled?<Check size={18}/>:<ArrowRight size={18}/>}</Link>
    </div>
  </motion.article>;
}
