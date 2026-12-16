export type Role = 'student' | 'teacher' | 'admin' | 'superadmin';
export type LessonType = 'video' | 'text' | 'quiz';
export interface QuizQuestion { id: string; question: string; options: string[]; correctAnswer?: number; explanation?: string }
export interface Lesson { id: string; title: string; duration: number; type: LessonType; contentText?: string; videoUrl?: string; videoAssetId?: string; quiz?: QuizQuestion[] }
export interface Module { id: string; title: string; lessons: Lesson[] }
export interface Course { id: string; title: string; description: string; category: string; author: string; authorId?: string; authorRole: string; duration: string; thumbnail: string; level: string; rating: number; students: number; featured?: boolean; status?: 'draft' | 'published' | 'archived'; createdAt?: string; modules: Module[] }
export interface User { id: string; name: string; email: string; role: Role; avatar: string; disabled?: boolean; createdAt?: string; completedLessons: string[]; enrolledCourses: string[]; quizScores: Record<string, number>; notes: Record<string, string>; activity: Record<string, number>; lastLesson?: { courseId: string; lessonId: string } }
export type CourseDraft = Omit<Course, 'id' | 'rating' | 'students'>;
export interface AdminUser { id: string; name: string; email: string; role: Role; disabled: boolean; createdAt: string; enrolledCount: number; completedCount: number }
export interface LearningRecord { id: string; studentId: string; studentName: string; courseId: string; courseTitle: string; totalLessons: number; completedLessons: number; progress: number; lastActivity: string | null }
export interface AdminStats { users: number; students: number; teachers: number; courses: number; enrollments: number; completedLessons: number }
export interface QuizFeedback { correct: boolean; correctAnswer: number; explanation: string }
export interface QuizResult { score: number; passed: boolean; correctCount: number; total: number; results: (QuizFeedback & { questionId: string })[]; user: User }
