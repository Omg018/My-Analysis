import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  subLabel?: string;
}

interface SearchableSelectProps {
  label?: string;
  required?: boolean;
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  emptyOptionLabel?: string;
  className?: string;
}

export function SearchableSelect({
  label,
  required = false,
  value,
  onChange,
  options,
  placeholder = 'Select an option...',
  emptyOptionLabel,
  className = '',
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const selected = useMemo(
    () => options.find((o) => o.value === value) || null,
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.subLabel && o.subLabel.toLowerCase().includes(q))
    );
  }, [options, query]);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {label && (
        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
          {label} {required && <span className="text-red-500">*</span>}
        </label>
      )}

      {/* Hidden native input for HTML5 required validation */}
      {required && (
        <input
          tabIndex={-1}
          required
          value={value}
          onChange={() => {}}
          className="sr-only"
          aria-hidden="true"
        />
      )}

      <button
        type="button"
        onClick={() => {
          setOpen((o) => !o);
          setQuery('');
        }}
        className="w-full px-3 py-2 text-xs text-left rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950 flex items-center justify-between gap-2 hover:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500"
      >
        <span className={`truncate ${selected ? 'text-slate-900 dark:text-white font-medium' : 'text-slate-400'}`}>
          {selected ? selected.label : emptyOptionLabel || placeholder}
        </span>
        <span className="flex items-center gap-1 shrink-0">
          {value && !required && (
            <X
              className="w-3.5 h-3.5 text-slate-400 hover:text-slate-700"
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
            />
          )}
          <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
        </span>
      </button>

      {open && (
        <div className="absolute left-0 right-0 mt-1 z-50 bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-600 rounded-xl shadow-2xl overflow-hidden">
          <div className="p-2 border-b border-slate-100 dark:border-navy-800 flex items-center gap-1.5 bg-slate-50 dark:bg-navy-950">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              autoFocus
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Type to search..."
              className="w-full text-xs bg-transparent focus:outline-none"
            />
          </div>
          <div className="max-h-52 overflow-y-auto py-1 text-xs">
            {emptyOptionLabel && (
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  setOpen(false);
                }}
                className="w-full text-left px-3 py-2 hover:bg-slate-100 dark:hover:bg-navy-800 text-slate-400"
              >
                {emptyOptionLabel}
              </button>
            )}
            {filtered.length === 0 ? (
              <p className="px-3 py-3 text-center text-slate-400">No matches found</p>
            ) : (
              filtered.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full text-left px-3 py-2 hover:bg-brand-50 dark:hover:bg-navy-800 flex flex-col ${
                    opt.value === value ? 'bg-brand-50 dark:bg-navy-800 text-brand-600 font-semibold' : ''
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {opt.subLabel && (
                    <span className="text-[10px] text-slate-400 truncate">{opt.subLabel}</span>
                  )}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

