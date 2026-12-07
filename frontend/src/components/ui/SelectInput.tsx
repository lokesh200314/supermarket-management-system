import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown, Search } from 'lucide-react';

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

interface MenuPosition {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
  openUpward: boolean;
}

export const SelectInput = React.forwardRef<HTMLSelectElement, SelectInputProps>(
  (
    {
      label,
      hint,
      error,
      options = [],
      placeholder,
      size = 'md',
      showRequiredMark,
      containerClassName = '',
      labelClassName = '',
      className = '',
      id,
      name,
      value,
      defaultValue,
      disabled = false,
      required,
      onChange,
      'aria-label': ariaLabel,
      ...rest
    },
    ref
  ) => {
    const generatedId = React.useId();
    const selectId = id ?? generatedId;
    const errorId = `${selectId}-error`;
    const listboxId = `${selectId}-listbox`;
    const isRequired = showRequiredMark ?? Boolean(required);

    const isControlled = value !== undefined;
    const [internalValue, setInternalValue] = useState<string>(() =>
      defaultValue !== undefined ? String(defaultValue) : ''
    );
    const currentValue = isControlled ? String(value ?? '') : internalValue;

    const [open, setOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
    const [menuPos, setMenuPos] = useState<MenuPosition | null>(null);

    const triggerRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const searchInputRef = useRef<HTMLInputElement>(null);
    const hiddenSelectRef = useRef<HTMLSelectElement>(null);

    // Combine forwarded ref with internal hidden select ref
    const assignSelectRef = useCallback(
      (node: HTMLSelectElement | null) => {
        hiddenSelectRef.current = node;
        if (typeof ref === 'function') {
          ref(node);
        } else if (ref) {
          ref.current = node;
        }
      },
      [ref]
    );

    const normalizedOptions = useMemo<SelectOption[]>(() => {
      if (placeholder !== undefined) {
        return [{ value: '', label: placeholder }, ...options];
      }
      return options;
    }, [options, placeholder]);

    const showSearch = options.length >= 8;

    const filteredOptions = useMemo(() => {
      const q = searchQuery.trim().toLowerCase();
      if (!q) return normalizedOptions;
      return normalizedOptions.filter((opt) =>
        opt.label.toLowerCase().includes(q)
      );
    }, [normalizedOptions, searchQuery]);

    const selectedOption = useMemo(
      () =>
        normalizedOptions.find((opt) => String(opt.value) === currentValue) ??
        null,
      [normalizedOptions, currentValue]
    );

    const displayLabel =
      selectedOption?.label ?? placeholder ?? 'Select option';
    const isPlaceholderActive =
      !selectedOption || (placeholder !== undefined && currentValue === '');

    const updateMenuPosition = useCallback(() => {
      const el = triggerRef.current;
      if (!el) return;

      const rect = el.getBoundingClientRect();
      const viewportW = window.innerWidth;
      const viewportH = window.innerHeight;
      const gap = 6;
      const spaceBelow = viewportH - rect.bottom - gap - 12;
      const spaceAbove = rect.top - gap - 12;
      const openUpward = spaceBelow < 210 && spaceAbove > spaceBelow;

      const desiredWidth = Math.max(rect.width, 160);
      const maxAllowedLeft = Math.max(8, viewportW - desiredWidth - 8);
      const left = Math.min(Math.max(8, rect.left), maxAllowedLeft);

      setMenuPos({
        top: openUpward ? undefined : rect.bottom + gap,
        bottom: openUpward ? viewportH - rect.top + gap : undefined,
        left,
        width: Math.min(desiredWidth, viewportW - 16),
        maxHeight: Math.min(260, Math.max(140, openUpward ? spaceAbove : spaceBelow)),
        openUpward,
      });
    }, []);

    const closeMenu = useCallback(() => {
      setOpen(false);
      setSearchQuery('');
      setHighlightedIndex(-1);
    }, []);

    const openMenu = useCallback(() => {
      if (disabled) return;
      updateMenuPosition();
      setSearchQuery('');
      const currentIdx = normalizedOptions.findIndex(
        (opt) => String(opt.value) === currentValue && !opt.disabled
      );
      setHighlightedIndex(currentIdx >= 0 ? currentIdx : 0);
      setOpen(true);
    }, [disabled, updateMenuPosition, normalizedOptions, currentValue]);

    const selectValue = useCallback(
      (opt: SelectOption) => {
        if (opt.disabled) return;
        const nextVal = String(opt.value);
        if (!isControlled) {
          setInternalValue(nextVal);
        }

        if (onChange) {
          const syntheticTarget = {
            value: nextVal,
            name: name ?? '',
            id: selectId,
          } as HTMLSelectElement;
          onChange({
            target: syntheticTarget,
            currentTarget: syntheticTarget,
          } as React.ChangeEvent<HTMLSelectElement>);
        }

        closeMenu();
        triggerRef.current?.focus();
      },
      [isControlled, onChange, name, selectId, closeMenu]
    );

    // Reposition on window resize / scroll while open
    useEffect(() => {
      if (!open) return;
      const handleReposition = () => updateMenuPosition();
      window.addEventListener('resize', handleReposition);
      window.addEventListener('scroll', handleReposition, true);
      return () => {
        window.removeEventListener('resize', handleReposition);
        window.removeEventListener('scroll', handleReposition, true);
      };
    }, [open, updateMenuPosition]);

    // Close on outside click
    useEffect(() => {
      if (!open) return;
      const handleOutside = (e: MouseEvent) => {
        const target = e.target as Node;
        if (
          triggerRef.current?.contains(target) ||
          menuRef.current?.contains(target)
        ) {
          return;
        }
        closeMenu();
      };
      document.addEventListener('mousedown', handleOutside);
      return () => document.removeEventListener('mousedown', handleOutside);
    }, [open, closeMenu]);

    // Autofocus search field when searchable dropdown opens
    useEffect(() => {
      if (open && showSearch) {
        requestAnimationFrame(() => searchInputRef.current?.focus());
      }
    }, [open, showSearch]);

    const handleTriggerKeyDown = (e: React.KeyboardEvent) => {
      if (disabled) return;

      if (e.key === 'Escape') {
        if (open) {
          e.preventDefault();
          closeMenu();
        }
        return;
      }

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!open) {
          openMenu();
          return;
        }
        if (filteredOptions.length === 0) return;
        const step = e.key === 'ArrowDown' ? 1 : -1;
        setHighlightedIndex((prev) => {
          let next = prev;
          for (let i = 0; i < filteredOptions.length; i++) {
            next =
              (next + step + filteredOptions.length) % filteredOptions.length;
            if (!filteredOptions[next]?.disabled) return next;
          }
          return prev;
        });
        return;
      }

      if (e.key === 'Enter' || e.key === ' ') {
        if (!open) {
          e.preventDefault();
          openMenu();
        } else if (
          e.key === 'Enter' &&
          highlightedIndex >= 0 &&
          filteredOptions[highlightedIndex]
        ) {
          e.preventDefault();
          selectValue(filteredOptions[highlightedIndex]);
        }
      }
    };

    const sizeStyles =
      size === 'sm'
        ? 'h-9 pl-3 pr-8 py-1.5 text-[13px] sm:text-[12px]'
        : 'min-h-[42px] pl-3.5 pr-9 py-2 text-[14px] sm:min-h-[38px] sm:text-[12.5px]';

    return (
      <div className={containerClassName}>
        {label && (
          <label
            htmlFor={selectId}
            onClick={() => !disabled && triggerRef.current?.focus()}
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

        {/* Hidden native select for form compatibility & ref forwarding */}
        <select
          ref={assignSelectRef}
          name={name}
          value={currentValue}
          required={required}
          disabled={disabled}
          tabIndex={-1}
          aria-hidden="true"
          onChange={() => {}}
          className="sr-only"
          {...rest}
        >
          {normalizedOptions.map((opt) => (
            <option key={String(opt.value)} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        {/* Styled Custom Trigger */}
        <div className="relative flex items-center">
          <button
            ref={triggerRef}
            id={selectId}
            type="button"
            role="combobox"
            aria-expanded={open}
            aria-haspopup="listbox"
            aria-controls={open ? listboxId : undefined}
            aria-label={ariaLabel}
            aria-required={isRequired || undefined}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            disabled={disabled}
            onClick={() => (open ? closeMenu() : openMenu())}
            onKeyDown={handleTriggerKeyDown}
            className={`flex w-full items-center justify-between gap-2 rounded-xl border text-left transition-all duration-150 focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 ${
              error
                ? 'border-red-500 bg-red-50/30 focus:border-red-500 focus:ring-red-500/20'
                : open
                  ? 'border-[#4E6EF2] bg-white ring-2 ring-[#4E6EF2]/15'
                  : 'border-slate-200 bg-white hover:border-slate-300 focus:border-[#4E6EF2] focus:ring-[#4E6EF2]/15'
            } ${sizeStyles} ${className}`}
          >
            <span
              className={`truncate ${
                isPlaceholderActive ? 'text-slate-400' : 'text-slate-800'
              }`}
            >
              {displayLabel}
            </span>
          </button>

          <ChevronDown
            className={`pointer-events-none absolute right-2.5 h-4 w-4 transition-transform duration-200 ${
              open ? 'rotate-180 text-[#4E6EF2]' : 'text-slate-400'
            }`}
            aria-hidden="true"
          />
        </div>

        {/* Portaled Animated Open-Down Menu */}
        {typeof document !== 'undefined' &&
          createPortal(
            <AnimatePresence>
              {open && menuPos && (
                <motion.div
                  ref={menuRef}
                  id={listboxId}
                  role="listbox"
                  initial={{
                    opacity: 0,
                    y: menuPos.openUpward ? 6 : -6,
                    scale: 0.98,
                  }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{
                    opacity: 0,
                    y: menuPos.openUpward ? 4 : -4,
                    scale: 0.98,
                  }}
                  transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                  style={{
                    position: 'fixed',
                    top: menuPos.top,
                    bottom: menuPos.bottom,
                    left: menuPos.left,
                    width: menuPos.width,
                  }}
                  className="z-[9999] overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-1.5 shadow-[0_18px_45px_rgba(30,41,59,0.16)] ring-1 ring-slate-900/5"
                >
                  {showSearch && (
                    <div className="mb-1.5 border-b border-slate-100 px-1 pb-1.5">
                      <div className="relative flex items-center">
                        <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
                        <input
                          ref={searchInputRef}
                          type="text"
                          value={searchQuery}
                          onChange={(e) => {
                            setSearchQuery(e.target.value);
                            setHighlightedIndex(0);
                          }}
                          onKeyDown={handleTriggerKeyDown}
                          placeholder="Search option..."
                          className="h-8 w-full rounded-xl bg-slate-50 pl-8 pr-2.5 text-[12px] text-slate-700 outline-none placeholder:text-slate-400 focus:bg-white focus:ring-1 focus:ring-[#4E6EF2]/40"
                        />
                      </div>
                    </div>
                  )}

                  <div
                    style={{ maxHeight: menuPos.maxHeight }}
                    className="space-y-0.5 overflow-y-auto overscroll-contain pr-0.5"
                  >
                    {filteredOptions.length === 0 ? (
                      <div className="px-3 py-4 text-center text-[12px] text-slate-400">
                        No matching options
                      </div>
                    ) : (
                      filteredOptions.map((opt, idx) => {
                        const isSelected = String(opt.value) === currentValue;
                        const isHighlighted = idx === highlightedIndex;
                        const isPlaceholderOpt =
                          placeholder !== undefined && opt.value === '';

                        return (
                          <button
                            key={String(opt.value)}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            disabled={opt.disabled}
                            onMouseEnter={() => setHighlightedIndex(idx)}
                            onClick={() => selectValue(opt)}
                            className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-[12.5px] transition-colors ${
                              opt.disabled
                                ? 'cursor-not-allowed text-slate-300'
                                : isSelected
                                  ? 'bg-[#EEF3FF] font-semibold text-[#4E6EF2]'
                                  : isHighlighted
                                    ? 'bg-slate-100 text-slate-900'
                                    : isPlaceholderOpt
                                      ? 'text-slate-400 hover:bg-slate-50'
                                      : 'font-medium text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span className="truncate">{opt.label}</span>
                            {isSelected && (
                              <Check
                                className="h-3.5 w-3.5 shrink-0 text-[#4E6EF2]"
                                strokeWidth={2.4}
                              />
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>,
            document.body
          )}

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
