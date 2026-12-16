import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, invalidateCsrf } from './api';
import { useAuthStore } from '../store/useAuthStore';
import { useCourseStore } from '../store/useCourseStore';
import type { User } from '../types';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const student: User = { id: 'student-1', name: 'Аружан Сейітова', email: 'aruzhan@example.kz', role: 'student', avatar: 'АС', completedLessons: [], enrolledCourses: ['oop'], quizScores: {}, notes: {}, activity: {} };

beforeEach(() => {
  invalidateCsrf();
  useAuthStore.setState({ user: null, error: null, initialized: false, loading: false });
  useCourseStore.setState({ courses: [], loading: false, error: null });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('server API client', () => {
  it('sends session cookies on reads without creating a CSRF session', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ courses: [] }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(api('/courses')).resolves.toEqual({ courses: [] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].credentials).toBe('include');
  });

  it('gets a fresh CSRF token after login rotates the session', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json({ csrfToken: 'anonymous-token' }))
      .mockResolvedValueOnce(json({ user: student }))
      .mockResolvedValueOnce(json({ csrfToken: 'authenticated-token' }))
      .mockResolvedValueOnce(json({ user: student }));
    vi.stubGlobal('fetch', fetchMock);
    await api('/auth/login', { method: 'POST', body: JSON.stringify({ email: student.email, password: 'test-password' }) });
    await api('/courses/oop/enroll', { method: 'POST' });
    expect(fetchMock.mock.calls[1][1].headers.get('X-CSRF-Token')).toBe('anonymous-token');
    expect(fetchMock.mock.calls[3][1].headers.get('X-CSRF-Token')).toBe('authenticated-token');
  });

  it('retries a rejected CSRF request once with the current session token', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json({ csrfToken: 'old' }))
      .mockResolvedValueOnce(json({ error: 'Сессия устарела. Обновите страницу и повторите действие.' }, 403))
      .mockResolvedValueOnce(json({ csrfToken: 'fresh' }))
      .mockResolvedValueOnce(json({ user: student }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(api('/courses/oop/enroll', { method: 'POST' })).resolves.toEqual({ user: student });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fetchMock.mock.calls[3][1].headers.get('X-CSRF-Token')).toBe('fresh');
  });

  it('turns network and HTML fallback responses into useful API errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(api('/courses')).rejects.toMatchObject({ status: 0 });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>Vite fallback</html>', { headers: { 'Content-Type': 'text/html' } })));
    await expect(api('/courses')).rejects.toBeInstanceOf(ApiError);
  });

  it('does not dispatch session expiration for an incorrect login password', async () => {
    const dispatchEvent = vi.fn();
    vi.stubGlobal('window', { dispatchEvent });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(json({ csrfToken: 'token' })).mockResolvedValueOnce(json({ error: 'Неверный email или пароль' }, 401)));
    await expect(api('/auth/login', { method: 'POST', body: '{}' })).rejects.toMatchObject({ status: 401 });
    expect(dispatchEvent).not.toHaveBeenCalled();
  });
});

describe('server-authoritative learning state', () => {
  it('shares one pending initialization promise across StrictMode callers', async () => {
    let resolveProfile!: (response: Response) => void;
    const profileResponse = new Promise<Response>(resolve => { resolveProfile = resolve; });
    const fetchMock = vi.fn().mockReturnValue(profileResponse);
    vi.stubGlobal('fetch', fetchMock);
    const first = useAuthStore.getState().initialize();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const second = useAuthStore.getState().initialize();
    expect(second).toBe(first);
    let secondCompleted = false;
    void second.then(() => { secondCompleted = true; });
    await Promise.resolve();
    expect(secondCompleted).toBe(false);
    resolveProfile(json({ user: student }));
    await Promise.all([first, second]);
    expect(secondCompleted).toBe(true);
    expect(useAuthStore.getState().user).toEqual(student);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('reports bootstrap failures and retries initialization after the server returns', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(useAuthStore.getState().initialize()).rejects.toMatchObject({ status: 0 });
    expect(useAuthStore.getState().initialized).toBe(true);
    expect(useAuthStore.getState().error).toBeTruthy();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ user: student })));
    await useAuthStore.getState().initialize();
    expect(useAuthStore.getState().user).toEqual(student);
    expect(useAuthStore.getState().error).toBeNull();
  });

  it('waits for in-flight progress writes before refreshing the user snapshot', async () => {
    useAuthStore.setState({ user: structuredClone(student) });
    const updated = { ...student, completedLessons: ['lesson-1'] };
    let resolveCompletion!: (response: Response) => void;
    const completionResponse = new Promise<Response>(resolve => { resolveCompletion = resolve; });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json({ csrfToken: 'token' }))
      .mockReturnValueOnce(completionResponse)
      .mockResolvedValueOnce(json({ user: updated }));
    vi.stubGlobal('fetch', fetchMock);
    const completion = useAuthStore.getState().completeLesson('oop', 'lesson-1');
    const refresh = useAuthStore.getState().refresh();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(fetchMock.mock.calls[1][0]).toBe('/api/lessons/lesson-1/complete');
    resolveCompletion(json({ user: updated }));
    await Promise.all([completion, refresh]);
    expect(fetchMock.mock.calls[2][0]).toBe('/api/auth/me');
    expect(useAuthStore.getState().user?.completedLessons).toEqual(['lesson-1']);
  });

  it('does not award completion when the server rejects the request', async () => {
    useAuthStore.setState({ user: structuredClone(student) });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(json({ csrfToken: 'token' })).mockResolvedValueOnce(json({ error: 'Сначала пройдите тест минимум на 70%' }, 409)));
    await expect(useAuthStore.getState().completeLesson('oop', 'quiz-1')).rejects.toMatchObject({ status: 409 });
    expect(useAuthStore.getState().user?.completedLessons).toEqual([]);
  });

  it('uses the server snapshot and score when submitting quiz answers', async () => {
    useAuthStore.setState({ user: structuredClone(student) });
    const updated = { ...student, quizScores: { 'quiz-1': 50 } };
    const result = { score: 50, passed: false, correctCount: 1, total: 2, results: [], user: updated };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(json({ csrfToken: 'token' })).mockResolvedValueOnce(json(result)));
    await expect(useAuthStore.getState().submitQuiz('quiz-1', [0, 1])).resolves.toEqual(result);
    expect(useAuthStore.getState().user).toEqual(updated);
    expect(useAuthStore.getState().user?.completedLessons).toEqual([]);
  });
});

describe('catalog loading', () => {
  it('rejects failed catalog reads so bootstrap can show an error and retry', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(useCourseStore.getState().fetchCourses()).rejects.toMatchObject({ status: 0 });
    expect(useCourseStore.getState().error).toBeTruthy();
    expect(useCourseStore.getState().loading).toBe(false);
  });

  it('does not replace a newly created course with a stale polling response', async () => {
    const draft = { title: 'OOP', description: 'Объектно-ориентированное программирование', category: 'Программирование', author: 'Әлихан Нұрланов', authorRole: 'Преподаватель', duration: '0 мин', thumbnail: 'code', level: 'Для всех', status: 'draft' as const, modules: [] };
    const course = { ...draft, id: 'new-course', rating: 0, students: 0 };
    let resolvePolling!: (response: Response) => void;
    const pollingResponse = new Promise<Response>(resolve => { resolvePolling = resolve; });
    vi.stubGlobal('fetch', vi.fn()
      .mockReturnValueOnce(pollingResponse)
      .mockResolvedValueOnce(json({ csrfToken: 'token' }))
      .mockResolvedValueOnce(json({ course })));
    const polling = useCourseStore.getState().fetchCourses();
    await useCourseStore.getState().addCourse(draft);
    resolvePolling(json({ courses: [] }));
    await polling;
    expect(useCourseStore.getState().courses).toEqual([course]);
    expect(useCourseStore.getState().loading).toBe(false);
  });
});
