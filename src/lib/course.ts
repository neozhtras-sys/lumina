import type { Course, Lesson, User } from '../types';
export function getLessons(course: Course): Lesson[] { return course.modules.flatMap(module => module.lessons); }
export function getCourseProgress(course: Course, user: User | null): number {
  const lessons = getLessons(course);
  if (!user || !lessons.length) return 0;
  return Math.round(lessons.filter(lesson => user.completedLessons.includes(lesson.id)).length / lessons.length * 100);
}
export function getNextLesson(course: Course, user: User | null): Lesson | undefined { const lessons=getLessons(course); return lessons.find(lesson=>!user?.completedLessons.includes(lesson.id)) ?? lessons[0]; }
export function getResumeLesson(course: Course, user: User | null): Lesson | undefined {
  const lessons = getLessons(course);
  const last = user?.lastLesson?.courseId === course.id ? lessons.find(item => item.id === user.lastLesson?.lessonId && !user.completedLessons.includes(item.id)) : undefined;
  return last ?? getNextLesson(course, user);
}
export function courseEntryHref(course: Course, user: User | null): string {
  const lesson = getResumeLesson(course, user);
  return `/course/${course.id}${lesson ? `?lesson=${lesson.id}` : ''}`;
}
export function formatCourseDuration(minutes: number): string { const total=Math.max(0,Math.ceil(minutes));const hours=Math.floor(total/60);const remainder=total%60;return hours?`${hours} ч${remainder?` ${remainder} мин`:''}`:`${remainder} мин`; }
