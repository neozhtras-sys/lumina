import { create } from 'zustand';
import { api } from '../lib/api';
import type { Course, CourseDraft, Lesson } from '../types';

interface CourseState {
  courses: Course[];
  loading: boolean;
  error: string | null;
  fetchCourses: () => Promise<void>;
  addCourse: (draft: CourseDraft) => Promise<string>;
  addModule: (courseId: string, title: string) => Promise<void>;
  addLesson: (courseId: string, moduleId: string, lesson: Omit<Lesson, 'id'>, summaryLanguage?: 'ru' | 'kk') => Promise<{lessonId: string; analysisNotice: string | null}>;
  updateCourse: (courseId: string, patch: Partial<Pick<Course, 'title' | 'description' | 'category' | 'level' | 'status' | 'authorId'>>) => Promise<void>;
  archiveCourse: (courseId: string) => Promise<void>;
}

let fetchVersion = 0;
export const useCourseStore = create<CourseState>((set, get) => {
  const replace = (course: Course) => {
    // A list request started before this write may contain an older catalog snapshot.
    fetchVersion++;
    set(state => ({ courses: state.courses.some(item => item.id === course.id) ? state.courses.map(item => item.id === course.id ? course : item) : [course, ...state.courses], loading: false, error: null }));
  };
  return {
    courses: [], loading: true, error: null,
    fetchCourses: async () => {
      const version = ++fetchVersion;
      set({ loading: true, error: null });
      try {
        const { courses } = await api<{ courses: Course[] }>('/courses');
        if (version === fetchVersion) set({ courses, loading: false });
      } catch (error) {
        if (version === fetchVersion) set({ courses: [], loading: false, error: error instanceof Error ? error.message : 'Не удалось загрузить дисциплины.' });
        throw error;
      }
    },
    addCourse: async draft => {
      const { course } = await api<{ course: Course }>('/courses', { method: 'POST', body: JSON.stringify(draft) });
      replace(course);
      return course.id;
    },
    addModule: async (courseId, title) => {
      const { course } = await api<{ course: Course }>(`/courses/${encodeURIComponent(courseId)}/modules`, { method: 'POST', body: JSON.stringify({ title: title.trim() }) });
      replace(course);
    },
    addLesson: async (courseId, moduleId, lesson, summaryLanguage) => {
      const { course, lessonId, analysisNotice } = await api<{ course: Course; lessonId: string; analysisNotice: string | null }>(`/courses/${encodeURIComponent(courseId)}/modules/${encodeURIComponent(moduleId)}/lessons`, { method: 'POST', body: JSON.stringify({...lesson, summaryLanguage}) });
      replace(course);
      return {lessonId, analysisNotice};
    },
    updateCourse: async (courseId, patch) => {
      const { course } = await api<{ course: Course }>(`/courses/${encodeURIComponent(courseId)}`, { method: 'PATCH', body: JSON.stringify(patch) });
      replace(course);
    },
    archiveCourse: async courseId => {
      await api<void>(`/courses/${encodeURIComponent(courseId)}`, { method: 'DELETE' });
      await get().fetchCourses();
    },
  };
});
