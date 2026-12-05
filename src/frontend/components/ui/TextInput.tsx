import React from 'react';

export interface TextInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label?: string;
  hint?: string;
  error?: string;
  leftIcon?: React.ReactNode;
  rightAdornment?: React.ReactNode;
  size?: 'sm' | 'md';
  /** Explicitly toggle the red required asterisk (defaults to Boolean(required)) */
  showRequiredMark?: boolean;
  containerClassName?: string;
  labelClassName?: string;
}

export const TextInput = React.forwardRef<HTMLInputElement, TextInputProps>(
  (
    {
      label,
      hint,
      error,
      leftIcon,
      rightAdornment,
      size = 'md',
      showRequiredMark,
      containerClassName = '',
      labelClassName = '',
      className = '',
      id,
      required,
      ...props
    },
    ref
  ) => {
    const generatedId = React.useId();
    const inputId = id ?? generatedId;
    const errorId = `${inputId}-error`;
    const isRequired = showRequiredMark ?? Boolean(required);

    const sizeStyles =
      size === 'sm'
        ? 'h-9 px-3 py-1.5 text-[13px] sm:text-[12px]'
        : 'min-h-[42px] px-3.5 py-2 text-[14px] sm:min-h-[38px] sm:text-[12.5px]';

    const leftPad = leftIcon ? (size === 'sm' ? 'pl-8' : 'pl-9') : '';
    const rightPad = rightAdornment ? 'pr-9' : '';

    return (
      <div className={containerClassName}>
        {label && (
          <label
            htmlFor={inputId}
            className={`mb-1 block text-[12px] font-medium text-slate-700 ${labelClassName}`}
          >
            {label}
            {isRequired && (
              <span
                className="ml-0.5 font-semibold text-red-600"
                aria-hidden="true"
              >
                *
              </span>
            )}
          </label>
        )}
        <div className="relative flex items-center">
          {leftIcon && (
            <span className="pointer-events-none absolute left-3 flex items-center text-slate-400">
              {leftIcon}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            required={required}
            aria-required={isRequired || undefined}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            className={`w-full rounded-xl border text-slate-800 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 ${
              error
                ? 'border-red-500 bg-red-50/30 focus:border-red-500 focus:ring-red-500/20'
                : 'border-slate-200 bg-white focus:border-[#4E6EF2] focus:ring-[#4E6EF2]/15'
            } ${sizeStyles} ${leftPad} ${rightPad} ${className}`}
            {...props}
          />
          {rightAdornment && (
            <span className="absolute right-2.5 flex items-center">
              {rightAdornment}
            </span>
          )}
        </div>
        {error ? (
          <p
            id={errorId}
            role="alert"
            className="mt-1 text-[11.5px] font-medium text-red-600"
          >
            {error}
          </p>
        ) : hint ? (
          <p className="mt-1 text-[11px] text-slate-400">{hint}</p>
        ) : null}
      </div>
    );
  }
);

TextInput.displayName = 'TextInput';

export interface TextareaInputProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
  showRequiredMark?: boolean;
  containerClassName?: string;
  labelClassName?: string;
}

export const TextareaInput = React.forwardRef<
  HTMLTextAreaElement,
  TextareaInputProps
>(
  (
    {
      label,
      hint,
      error,
      showRequiredMark,
      containerClassName = '',
      labelClassName = '',
      className = '',
      id,
      required,
      ...props
    },
    ref
  ) => {
    const generatedId = React.useId();
    const textareaId = id ?? generatedId;
    const errorId = `${textareaId}-error`;
    const isRequired = showRequiredMark ?? Boolean(required);

    return (
      <div className={containerClassName}>
        {label && (
          <label
            htmlFor={textareaId}
            className={`mb-1 block text-[12px] font-medium text-slate-700 ${labelClassName}`}
          >
            {label}
            {isRequired && (
              <span
                className="ml-0.5 font-semibold text-red-600"
                aria-hidden="true"
              >
                *
              </span>
            )}
          </label>
        )}
        <textarea
          ref={ref}
          id={textareaId}
          required={required}
          aria-required={isRequired || undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={`w-full rounded-xl border px-3.5 py-2 text-[14px] text-slate-800 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 sm:text-[12.5px] ${
            error
              ? 'border-red-500 bg-red-50/30 focus:border-red-500 focus:ring-red-500/20'
              : 'border-slate-200 bg-white focus:border-[#4E6EF2] focus:ring-[#4E6EF2]/15'
          } ${className}`}
          {...props}
        />
        {error ? (
          <p
            id={errorId}
            role="alert"
            className="mt-1 text-[11.5px] font-medium text-red-600"
          >
            {error}
          </p>
        ) : hint ? (
          <p className="mt-1 text-[11px] text-slate-400">{hint}</p>
        ) : null}
      </div>
    );
  }
);

TextareaInput.displayName = 'TextareaInput';
