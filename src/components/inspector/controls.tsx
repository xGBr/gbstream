import React from 'react';

export interface SwitchControlProps {
  checked: boolean;
  onChange: () => void;
  label: string;
  disabled?: boolean;
  testId?: string;
}

export const SwitchControl: React.FC<SwitchControlProps> = ({
  checked,
  onChange,
  label,
  disabled = false,
  testId,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    data-testid={testId}
    disabled={disabled}
    onClick={onChange}
    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
      disabled
        ? 'bg-zinc-800 opacity-50 cursor-not-allowed'
        : checked
        ? 'bg-amber-500 cursor-pointer'
        : 'bg-zinc-700 hover:bg-zinc-600 cursor-pointer'
    }`}
  >
    <span
      aria-hidden="true"
      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
        checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
      }`}
    />
  </button>
);

interface ToggleRowProps {
  title: string;
  description: string;
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
  testId?: string;
}

export const ToggleRow: React.FC<ToggleRowProps> = ({
  title,
  description,
  checked,
  onChange,
  disabled = false,
  testId,
}) => (
  <div className="flex items-start justify-between gap-3 py-1">
    <div className="min-w-0">
      <div className="text-xs font-medium text-zinc-100 leading-snug">{title}</div>
      <p className="text-[11px] text-zinc-400 leading-relaxed mt-0.5">{description}</p>
    </div>
    <div className="pt-0.5 shrink-0">
      <SwitchControl
        checked={checked}
        onChange={onChange}
        label={title}
        disabled={disabled}
        testId={testId}
      />
    </div>
  </div>
);

