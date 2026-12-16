import { create } from 'zustand';
import { api } from '../lib/api';
import type { QuizFeedback, QuizResult, User } from '../types';

interface AuthState {
  user: User | null;
  loading: boolean;
  initialized: boolean;
  error: string | null;
  initialize: () => Promise<void>;
  refresh: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (name: string, email: string) => Promise<void>;
  enroll: (courseId: string) => Promise<void>;
  completeLesson: (courseId: string, lessonId: string) => Promise<void>;
  saveNote: (lessonId: string, text: string) => Promise<void>;
  setLastLesson: (courseId: string, lessonId: string) => Promise<void>;
  submitQuiz: (lessonId: string, answers: number[]) => Promise<QuizResult>;
  checkQuizAnswer: (lessonId: string, questionId: string, answer: number) => Promise<QuizFeedback>;
}

// Snapshot mutations are queued so a slower response cannot overwrite newer progress.
let mutationQueue: Promise<unknown> = Promise.resolve();
let identityVersion = 0;
let initializationRequest: Promise<void> | null = null;
function ordered<T>(operation: () => Promise<T>): Promise<T> {
  const result = mutationQueue.then(operation, operation);
  mutationQueue = result.catch(() => undefined);
  return result;
}

export const useAuthStore = create<AuthState>((set, get) => {
  const snapshot = (path: string, method: string, body?: unknown) => ordered(async () => {
    const version = identityVersion;
    const { user } = await api<{ user: User }>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
    if (version === identityVersion) set({ user, error: null });
  });
  const refresh = () => ordered(async () => {
    const version = identityVersion;
    set({ loading: true, error: null });
    try {
      const { user } = await api<{ user: User | null }>('/auth/me');
      if (version === identityVersion) set({ user, initialized: true });
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Не удалось загрузить профиль.', initialized: true });
      throw error;
    } finally { set({ loading: false }); }
  });
  const authenticate = async (path: string, body: unknown) => {
    set({ loading: true, error: null });
    try {
      await ordered(async () => {
        const { user } = await api<{ user: User }>(path, { method: 'POST', body: JSON.stringify(body) });
        identityVersion++;
        set({ user, initialized: true, error: null });
      });
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Не удалось войти.' });
      throw error;
    } finally { set({ loading: false }); }
  };
  return {
    user: null, loading: false, initialized: false, error: null,
    initialize: () => {
      if (initializationRequest) return initializationRequest;
      if (get().initialized && !get().error) return Promise.resolve();
      initializationRequest = refresh().finally(() => { initializationRequest = null; });
      return initializationRequest;
    },
    refresh,
    login: (email, password) => authenticate('/auth/login', { email: email.trim(), password }),
    register: (name, email, password) => authenticate('/auth/register', { name: name.trim(), email: email.trim(), password }),
    logout: () => ordered(async () => {
      await api<void>('/auth/logout', { method: 'POST' });
      identityVersion++;
      set({ user: null, error: null });
    }),
    updateProfile: (name, email) => snapshot('/auth/profile', 'PATCH', { name: name.trim(), email: email.trim() }),
    enroll: courseId => snapshot(`/courses/${encodeURIComponent(courseId)}/enroll`, 'POST'),
    completeLesson: (_courseId, lessonId) => snapshot(`/lessons/${encodeURIComponent(lessonId)}/complete`, 'POST'),
    saveNote: (lessonId, text) => snapshot(`/lessons/${encodeURIComponent(lessonId)}/note`, 'PUT', { text }),
    setLastLesson: (courseId, lessonId) => snapshot('/progress/last-lesson', 'PUT', { courseId, lessonId }),
    submitQuiz: (lessonId, answers) => ordered(async () => {
      const version = identityVersion;
      const result = await api<QuizResult>(`/lessons/${encodeURIComponent(lessonId)}/quiz/submit`, { method: 'POST', body: JSON.stringify({ answers }) });
      if (version === identityVersion) set({ user: result.user });
      return result;
    }),
    checkQuizAnswer: (lessonId, questionId, answer) => api<QuizFeedback>(`/lessons/${encodeURIComponent(lessonId)}/quiz/check`, { method: 'POST', body: JSON.stringify({ questionId, answer }) }),
  };
});

if (typeof window !== 'undefined') window.addEventListener('lumina:unauthorized', () => {
  identityVersion++;
  useAuthStore.setState({ user: null, initialized: true, error: 'Сессия завершилась. Войдите снова.' });
});
