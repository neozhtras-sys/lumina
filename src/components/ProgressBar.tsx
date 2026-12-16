import { motion } from 'framer-motion';

interface ProgressBarProps {
  value: number;
  className?: string;
  showLabel?: boolean;
}

export default function ProgressBar({ value, className = '', showLabel = false }: ProgressBarProps) {
  const safeValue = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  return <div className={`learning-progress ${className}`}>
    {showLabel && <div className="learning-progress-label"><span>Прогресс обучения</span><strong>{Math.round(safeValue)}%</strong></div>}
    <div className="learning-progress-track" role="progressbar" aria-label="Прогресс обучения" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(safeValue)}>
      <motion.div className="learning-progress-fill" initial={{ width: 0 }} animate={{ width: `${safeValue}%` }} transition={{ duration: .7, ease: 'easeOut' }} />
    </div>
  </div>;
}
