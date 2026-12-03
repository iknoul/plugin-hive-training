import { InputHTMLAttributes } from "react";
import { FieldShell } from "./FieldShell";
import { useFieldControl } from "./useFieldControl";

interface TextFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'size'> {
  label: string;
  hideLabel?: boolean;
  hint?: string;                      // 1. new prop
  error?: string;
  onChange: (value: string) => void;
}

export function TextField({
  label, hideLabel, hint, error, onChange, className, id, ...rest   // 2. destructure hint
}: Readonly<TextFieldProps>) {
  const { fieldId, controlProps } = useFieldControl(id, error, hint);  // 3. pass hint

  return (
    <FieldShell
      id={fieldId} label={label} hideLabel={hideLabel}
      hint={hint} error={error} className={className}   // 3. pass hint
    >
      <input {...controlProps} onChange={(e) => onChange(e.target.value)} {...rest} />
    </FieldShell>
  );
}