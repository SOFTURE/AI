"use client";

// The two inputs @softure-ai/ui has no field for: a multi-line text and a local date-time. Both sit in ui's `Field`
// (label, hint, error), replay what was typed after a refused submit, and use ui's input classes.
import { Field, getDescribedBy, INPUT_CLASS, useFieldError, useFieldValue } from "@softure-ai/ui";
import { useId } from "react";

const TEXTAREA_CLASS =
  "sft:m-0 sft:box-border sft:block sft:min-h-10 sft:w-full sft:resize-y sft:rounded-control sft:border sft:border-border-strong sft:bg-surface sft:px-3 sft:py-2 sft:font-sans sft:text-base sft:text-foreground sft:outline-none sft:transition-colors sft:duration-(--sft-duration-fast) sft:hover:border-foreground sft:focus:border-focus sft:focus:ring-1 sft:focus:ring-focus sft:disabled:cursor-not-allowed sft:disabled:opacity-50 sft:sm:text-sm";

interface InputFieldProps {
  readonly name: string;
  readonly label: string;
  readonly hint?: string;
  readonly defaultValue?: string;
  readonly required?: boolean;
  readonly unstyled?: boolean;
}

export function TextAreaField({ name, label, hint, defaultValue = "", required = false, rows = 8, maxLength, unstyled }: InputFieldProps & { readonly rows?: number; readonly maxLength?: number }) {
  const id = useId();
  const value = useFieldValue(name, defaultValue);
  const error = useFieldError(name);
  const errorId = error === undefined || error === "" ? undefined : `${id}-error`;
  const hintId = `${id}-hint`;
  return (
    <Field label={label} fieldId={id} hint={hint} hintId={hintId} error={error} errorId={errorId} unstyled={unstyled}>
      <textarea
        // Remounted on a replay, so a refused submit shows what was typed.
        key={value}
        id={id}
        name={name}
        rows={rows}
        defaultValue={value}
        required={required}
        maxLength={maxLength}
        aria-invalid={errorId === undefined ? undefined : true}
        aria-describedby={getDescribedBy({ errorId, hintId, hasBlockHint: hint !== undefined })}
        className={unstyled === true ? undefined : TEXTAREA_CLASS}
      />
    </Field>
  );
}

export function DateTimeField({ name, label, hint, defaultValue = "", unstyled }: InputFieldProps) {
  const id = useId();
  const value = useFieldValue(name, defaultValue);
  const error = useFieldError(name);
  const errorId = error === undefined || error === "" ? undefined : `${id}-error`;
  const hintId = `${id}-hint`;
  return (
    <Field label={label} fieldId={id} hint={hint} hintId={hintId} error={error} errorId={errorId} unstyled={unstyled}>
      <input
        key={value}
        id={id}
        name={name}
        type="datetime-local"
        defaultValue={value}
        aria-invalid={errorId === undefined ? undefined : true}
        aria-describedby={getDescribedBy({ errorId, hintId, hasBlockHint: hint !== undefined })}
        className={unstyled === true ? undefined : INPUT_CLASS}
      />
    </Field>
  );
}
