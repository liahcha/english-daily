import React from 'react';
import styles from './components.module.css';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  subtle?: boolean;
}

export const Card: React.FC<CardProps> = ({ subtle = false, className = '', children, ...rest }) => (
  <div className={`${subtle ? styles.cardSubtle : styles.card} ${className}`.trim()} {...rest}>
    {children}
  </div>
);

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  fullWidth?: boolean;
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  fullWidth = false,
  className = '',
  type = 'button',
  children,
  ...rest
}) => {
  const variantClass =
    variant === 'primary'
      ? styles.buttonPrimary
      : variant === 'ghost'
        ? styles.buttonGhost
        : variant === 'danger'
          ? styles.buttonDanger
          : styles.buttonSecondary;

  return (
    <button
      type={type}
      className={`${styles.button} ${variantClass} ${fullWidth ? styles.buttonFull : ''} ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
};

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'warn' | 'danger';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

export const Badge: React.FC<BadgeProps> = ({ tone = 'neutral', className = '', children, ...rest }) => {
  const toneClass =
    tone === 'accent'
      ? styles.badgeAccent
      : tone === 'success'
        ? styles.badgeSuccess
        : tone === 'warn'
          ? styles.badgeWarn
          : tone === 'danger'
            ? styles.badgeDanger
            : styles.badgeNeutral;

  return (
    <span className={`${styles.badge} ${toneClass} ${className}`.trim()} {...rest}>
      {children}
    </span>
  );
};

/**
 * Spec F7: Displays SRS Box 0..4 mastery as a 5-dot indicator.
 */
export const MasteryDots: React.FC<{ box: number }> = ({ box }) => {
  const filled = Math.min(5, Math.max(1, box + 1));
  return (
    <span
      className={styles.masteryDots}
      role="img"
      aria-label={`숙달도 5단계 중 ${filled}단계 (Box ${box})`}
      title={`Box ${box} / 4`}
    >
      {[0, 1, 2, 3, 4].map((idx) => (
        <span
          key={idx}
          className={`${styles.masteryDot} ${idx < filled ? styles.masteryDotFilled : ''}`}
        />
      ))}
    </span>
  );
};

export const Skeleton: React.FC<{ height?: number; width?: string }> = ({
  height = 20,
  width = '100%',
}) => <div className={styles.skeleton} style={{ height, width }} aria-hidden="true" />;

export interface EmptyStateProps {
  icon?: string;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon = '📚',
  title,
  description,
  action,
}) => (
  <div className={styles.emptyState}>
    <span className={styles.emptyIcon} aria-hidden="true">
      {icon}
    </span>
    <h3 className="type-title">{title}</h3>
    <p className={styles.emptyDesc}>{description}</p>
    {action}
  </div>
);

/**
 * Spec 1.4: Never convey correctness by color alone — always pair icon (✓ / ✕ / !) + text.
 */
export const FeedbackBanner: React.FC<{
  tone: 'success' | 'danger' | 'warn';
  title: string;
  children?: React.ReactNode;
}> = ({ tone, title, children }) => {
  const cls =
    tone === 'success'
      ? styles.feedbackSuccess
      : tone === 'danger'
        ? styles.feedbackDanger
        : styles.feedbackWarn;
  const icon = tone === 'success' ? '✓' : tone === 'danger' ? '✕' : '!';

  return (
    <div className={`${styles.feedbackBanner} ${cls}`} role="status" aria-live="polite">
      <span className={styles.feedbackIcon} aria-hidden="true">
        {icon}
      </span>
      <div>
        <strong>{title}</strong>
        {children && <div>{children}</div>}
      </div>
    </div>
  );
};

export const Toast: React.FC<{ message: string | null }> = ({ message }) => {
  if (!message) return null;
  return (
    <div className={styles.toast} role="status" aria-live="polite">
      {message}
    </div>
  );
};
