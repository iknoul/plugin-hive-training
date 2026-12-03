import type { ReactNode } from 'react';
import styles from './Field.module.css';

interface FieldShellProps {
  id: string;
  label: string;
  /** Keep the label for screen readers only (e.g. toolbar filters) */
  hideLabel?: boolean;
  /** Helper text shown under the field (hidden while there is an error) */
  hint?: string;
  /** Validation message shown under the field */
  error?: string;
  className?: string;
  children: ReactNode;
}

export function FieldShell({
  id, label, hideLabel = false, hint, error, className, children,
}: Readonly<FieldShellProps>) {
  return (
    <div className={[styles.field, className].filter(Boolean).join(' ')}>
      <label htmlFor={id} className={hideLabel ? styles.srOnly : styles.label}>
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className={styles.err} role="alert">
         * {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className={styles.hint}>
            {hint}
          </p>
        )
      )}
    </div>
  );
}