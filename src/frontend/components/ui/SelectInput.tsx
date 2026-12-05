import React from 'react';
import { ChevronDown } from 'lucide-react';

export interface SelectOption {
  value: string | number;
  label: string;
  disabled?: boolean;
}

export interface SelectInputProps
  extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
  label?: string;
  hint?: string;
  error?: string;
  options?: SelectOption[];
  placeholder?: string;
  size?: 'sm' | 'md';
  /** Explicitly toggle the red required asterisk (defaults to Boolean(required)) */
  showRequiredMark?: boolean;
  containerClassName?: string;
  labelClassName?: string;
}

export const SelectInput = React.forwardRef<HTMLSelectElement, SelectInputProps>(
  (
    {
      label,
      hint,
      error,
      options,
      placeholder,
      size = 'md',
      showRequiredMark,
      containerClassName = '',
      labelClassName = '',
      className = '',
      id,
      required,
      children,
      ...props
    },
    ref
  ) => {
    const generatedId = React.useId();
    const selectId = id ?? generatedId;
    const errorId = `${selectId}-error`;
    const isRequired = showRequiredMark ?? Boolean(required);

    const sizeStyles =
      size === 'sm'
        ? 'h-9 pl-3 pr-8 py-1.5 text-[13px] sm:text-[12px]'
        : 'min-h-[42px] pl-3.5 pr-9 py-2 text-[14px] sm:min-h-[38px] sm:text-[12.5px]';

    return (
      <div className={containerClassName}>
        {label && (
          <label
            htmlFor={selectId}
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
          <select
            ref={ref}
            id={selectId}
            required={required}
            aria-required={isRequired || undefined}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            className={`w-full appearance-none rounded-xl border text-slate-800 transition-colors focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 ${
              error
                ? 'border-red-500 bg-red-50/30 focus:border-red-500 focus:ring-red-500/20'
                : 'border-slate-200 bg-white focus:border-[#4E6EF2] focus:ring-[#4E6EF2]/15'
            } ${sizeStyles} ${className}`}
            {...props}
          >
            {placeholder !== undefined && (
              <option value="">{placeholder}</option>
            )}
            {options
              ? options.map((opt) => (
                  <option
                    key={String(opt.value)}
                    value={opt.value}
                    disabled={opt.disabled}
                  >
                    {opt.label}
                  </option>
                ))
              : children}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-2.5 h-4 w-4 text-slate-400"
            aria-hidden="true"
          />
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

SelectInput.displayName = 'SelectInput';
