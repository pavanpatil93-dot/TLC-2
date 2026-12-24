import React from 'react';

export interface OptionItem<T extends string> {
  value: T;
  label: string;
  count?: number;
  disabled?: boolean;
}

interface SegmentedButtonsProps<T extends string> {
  label?: string;
  options: OptionItem<T>[];
  value: T | null;
  onChange: (value: T) => void;
  className?: string;
}

/**
 * Tap-to-select segmented buttons (44px min height, white bg, charcoal text, TLC orange active).
 */
export function SegmentedButtons<T extends string>({
  label,
  options,
  value,
  onChange,
  className = '',
}: SegmentedButtonsProps<T>) {
  return (
    <div className={`space-y-1.5 ${className}`}>
      {label && (
        <div className="text-xs font-semibold text-[#202629] dark:text-[#F5F5F2]">{label}</div>
      )}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
        {options.map((opt) => {
          const active = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              disabled={opt.disabled}
              aria-pressed={active}
              onClick={() => onChange(opt.value)}
              className={`min-h-11 px-3 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed ${
                active
                  ? 'border-[#E96932] bg-[#E96932] text-[#121619]'
                  : 'border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-[#202629] dark:text-[#F5F5F2] hover:border-[#E96932]'
              }`}
            >
              <span>{opt.label}</span>
              {opt.count !== undefined && (
                <span className="ml-1.5 text-[11px] font-mono-num opacity-80">({opt.count})</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface MultiSelectChipsProps<T extends string> {
  label?: string;
  options: OptionItem<T>[];
  values: T[];
  onChange: (values: T[]) => void;
  className?: string;
}

/**
 * Tap-to-select multi-select chips (44px min height, wrapping cleanly with no horizontal overflow).
 */
export function MultiSelectChips<T extends string>({
  label,
  options,
  values,
  onChange,
  className = '',
}: MultiSelectChipsProps<T>) {
  const toggle = (val: T) => {
    if (values.includes(val)) onChange(values.filter((v) => v !== val));
    else onChange([...values, val]);
  };

  return (
    <div className={`space-y-1.5 ${className}`}>
      {label && (
        <div className="text-xs font-semibold text-[#202629] dark:text-[#F5F5F2]">{label}</div>
      )}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
        {options.map((opt) => {
          const active = values.includes(opt.value);
          return (
            <button
              key={opt.value}
              type="button"
              disabled={opt.disabled}
              aria-pressed={active}
              onClick={() => toggle(opt.value)}
              className={`min-h-11 px-3 rounded-full border text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed ${
                active
                  ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D] font-semibold'
                  : 'border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-[#202629] dark:text-[#F5F5F2] hover:border-[#E96932]'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface NumericInputProps {
  id?: string;
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  unit?: string;
  placeholder?: string;
  required?: boolean;
  decimal?: boolean;
  className?: string;
}

/**
 * Mobile-first numeric input (44-48px height, numeric/decimal keyboard, explicit unit).
 */
export const NumericInput: React.FC<NumericInputProps> = ({
  id,
  label,
  value,
  onChange,
  unit,
  placeholder = '0',
  required = false,
  decimal = true,
  className = '',
}) => (
  <div className={`space-y-1 min-w-0 ${className}`}>
    <label htmlFor={id} className="block text-xs font-semibold text-[#202629] dark:text-[#F5F5F2]">
      {label}
      {required && <span className="text-[#E96932] ml-0.5">*</span>}
    </label>
    <div className="flex items-center rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] focus-within:border-[#E96932] overflow-hidden">
      <input
        id={id}
        type="text"
        inputMode={decimal ? 'decimal' : 'numeric'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        required={required}
        className="min-h-11 h-11 sm:h-12 w-full min-w-0 bg-transparent px-3 text-base sm:text-sm font-mono-num text-[#202629] dark:text-[#F5F5F2] outline-none"
      />
      {unit && (
        <span className="shrink-0 px-3 text-xs font-medium text-[#646D72] dark:text-[#9AA3A8] border-l border-[#ECE9E3] dark:border-[#252C32]">
          {unit}
        </span>
      )}
    </div>
  </div>
);

interface RangeInputsProps {
  label: string;
  minValue: string | number;
  maxValue: string | number;
  onMinChange: (value: string) => void;
  onMaxChange: (value: string) => void;
  unit?: string;
  minPlaceholder?: string;
  maxPlaceholder?: string;
  decimal?: boolean;
}

/**
 * Separate min/max numeric range inputs with explicit unit.
 */
export const RangeInputs: React.FC<RangeInputsProps> = ({
  label,
  minValue,
  maxValue,
  onMinChange,
  onMaxChange,
  unit,
  minPlaceholder = 'Min',
  maxPlaceholder = 'Max',
  decimal = true,
}) => (
  <div className="space-y-1.5 min-w-0">
    <div className="text-xs font-semibold text-[#202629] dark:text-[#F5F5F2]">
      {label}
      {unit && <span className="ml-1 font-normal text-[#646D72] dark:text-[#9AA3A8]">({unit})</span>}
    </div>
    <div className="grid grid-cols-2 gap-2">
      <NumericInput
        label="Min"
        value={minValue}
        onChange={onMinChange}
        placeholder={minPlaceholder}
        unit={unit}
        decimal={decimal}
      />
      <NumericInput
        label="Max"
        value={maxValue}
        onChange={onMaxChange}
        placeholder={maxPlaceholder}
        unit={unit}
        decimal={decimal}
      />
    </div>
  </div>
);
