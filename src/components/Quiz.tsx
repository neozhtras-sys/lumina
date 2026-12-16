import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Check, CircleCheck, CircleX, RotateCcw, Sparkles, Trophy } from 'lucide-react';
import type { QuizFeedback, QuizQuestion, QuizResult } from '../types';
import { useAuthStore } from '../store/useAuthStore';
import ProgressBar from './ProgressBar';

interface QuizProps {
  lessonId: string;
  questions: QuizQuestion[];
  savedScore?: number;
  onPass: () => void;
  canSave: boolean;
  canPreview: boolean;
}

export default function Quiz({ lessonId, questions, savedScore, onPass, canSave, canPreview }: QuizProps) {
  const checkQuizAnswer = useAuthStore(state => state.checkQuizAnswer);
  const submitQuiz = useAuthStore(state => state.submitQuiz);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState<number[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<QuizFeedback | null>(null);
  const [result, setResult] = useState<QuizResult | null>(null);
  const [previewFinished, setPreviewFinished] = useState(false);
  const [showSavedResult, setShowSavedResult] = useState(savedScore !== undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const question = questions[questionIndex];

  if (!question) return <div className="lesson-empty">В этом тесте пока нет вопросов. Преподаватель добавит их позже.</div>;
  if (!canSave && !canPreview) return <div className="lesson-empty"><h3>Тест доступен после записи</h3><p>Войдите как студент и запишитесь на дисциплину, чтобы отвечать на вопросы. Проверка и сохранение результатов выполняются сервером.</p></div>;

  async function choose(answer: number) {
    if (selected !== null || busy) return;
    setBusy(true); setError('');
    try {
      const checked = await checkQuizAnswer(lessonId, question.id, answer);
      setSelected(answer);
      setFeedback(checked);
      setAnswers(previous => [...previous, answer]);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Не удалось проверить ответ.'); }
    finally { setBusy(false); }
  }

  async function next() {
    if (selected === null || busy) return;
    setError('');
    if (questionIndex + 1 < questions.length) {
      setQuestionIndex(previous => previous + 1);
      setSelected(null); setFeedback(null);
      return;
    }
    if (!canSave) { setPreviewFinished(true); return; }
    setBusy(true);
    try {
      const checked = await submitQuiz(lessonId, answers);
      setResult(checked);
      if (checked.passed) onPass();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Не удалось сохранить попытку. Повторите отправку.'); }
    finally { setBusy(false); }
  }

  function retry() {
    setShowSavedResult(false); setQuestionIndex(0); setAnswers([]); setSelected(null);
    setFeedback(null); setResult(null); setPreviewFinished(false); setError('');
  }

  return <section className="lesson-quiz" aria-busy={busy}>
    {showSavedResult && savedScore !== undefined ? <motion.div className="quiz-results" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
      <div className={`quiz-result-icon ${savedScore >= 70 ? 'is-success' : 'is-retry'}`}>{savedScore >= 70 ? <Trophy size={35} /> : <RotateCcw size={32} />}</div>
      <span className="eyebrow">ВАШ СОХРАНЁННЫЙ РЕЗУЛЬТАТ</span>
      <h2>{savedScore >= 70 ? 'Тест зачтён' : 'Проходной балл не набран'}</h2>
      <p>Лучший результат загружен из базы данных. Тест можно пройти повторно.</p>
      <div className={`quiz-big-score ${savedScore >= 70 ? 'is-success' : ''}`}>{savedScore}<span>%</span></div>
      <p className="quiz-save-note"><CircleCheck size={16} />Для зачёта нужно набрать 70%. Количество попыток не ограничено.</p>
      <button className="button button-secondary" onClick={retry}><RotateCcw size={17} />Пройти повторно</button>
    </motion.div> : result ? <motion.div className="quiz-results" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
      <div className={`quiz-result-icon ${result.passed ? 'is-success' : 'is-retry'}`}>{result.passed ? <Trophy size={35} /> : <RotateCcw size={32} />}</div>
      <span className="eyebrow">РЕЗУЛЬТАТ ПОПЫТКИ</span>
      <h2>{result.passed ? 'Проходной балл набран' : 'Проходной балл не набран'}</h2>
      <p>Правильных ответов: {result.correctCount} из {result.total}. Для зачёта нужно набрать 70%.</p>
      <div className={`quiz-big-score ${result.passed ? 'is-success' : ''}`}>{result.score}<span>%</span></div>
      <p className="quiz-save-note"><CircleCheck size={16} />{result.passed ? 'Сервер сохранил результат и завершил урок.' : 'Попытка сохранена. Изучите материал и пройдите тест ещё раз.'}</p>
      <button className="button button-secondary" onClick={retry}><RotateCcw size={17} />Пройти ещё раз</button>
    </motion.div> : previewFinished ? <div className="quiz-results"><CircleCheck size={38} /><h2>Предпросмотр теста завершён</h2><p>Сервер проверил ответы. Предпросмотр преподавателя не создаёт учебных попыток и прогресса.</p><button className="button button-secondary" onClick={retry}><RotateCcw size={17} />Повторить предпросмотр</button></div> : <>
      <div className="quiz-heading"><span className="lesson-tag"><Sparkles size={14} />Проверочный тест</span>{savedScore !== undefined && <span className="quiz-best">Лучший результат: {savedScore}%</span>}</div>
      {!canSave && <p className="quiz-save-note">Предпросмотр преподавателя · результат не сохраняется</p>}
      <div className="quiz-count"><span>Вопрос {questionIndex + 1} <span className="muted">из {questions.length}</span></span><span className="muted">Для зачёта: 70%</span></div>
      <ProgressBar value={(questionIndex / questions.length) * 100} />
      <AnimatePresence mode="wait"><motion.div key={question.id} initial={{ opacity: 0, x: 15 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -15 }} transition={{ duration: .18 }}>
        <h2 className="quiz-question">{question.question}</h2>
        <div className="quiz-options" role="group" aria-label="Варианты ответа">{question.options.map((option, index) => {
          const isCorrect = feedback !== null && index === feedback.correctAnswer;
          const isWrong = selected === index && feedback !== null && !feedback.correct;
          return <button key={`${question.id}-${index}`} disabled={selected !== null || busy} onClick={() => void choose(index)} className={`quiz-option ${isCorrect ? 'is-correct' : ''} ${isWrong ? 'is-wrong' : ''}`}>
            <span className="quiz-option-letter">{String.fromCharCode(65 + index)}</span><span>{option}</span>{isCorrect ? <CircleCheck size={20} /> : isWrong ? <CircleX size={20} /> : <span className="quiz-option-radio" />}
          </button>;
        })}</div>
        {feedback && <motion.div role="status" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className={`quiz-explanation ${feedback.correct ? 'is-correct' : 'is-wrong'}`}>
          <strong>{feedback.correct ? <><Check size={18} />Правильный ответ</> : <><CircleX size={18} />Неверный ответ</>}</strong><p>{feedback.explanation}</p>
        </motion.div>}
      </motion.div></AnimatePresence>
      {error && <p className="account-alert error" role="alert">{error}</p>}
      {busy && <p className="muted" role="status">Проверяем на сервере…</p>}
      <button className="button button-primary quiz-next" disabled={selected === null || busy} onClick={() => void next()}>{busy ? 'Обработка…' : questionIndex + 1 === questions.length ? 'Завершить тест' : 'Следующий вопрос'}<ArrowRight size={17} /></button>
    </>}
  </section>;
}
