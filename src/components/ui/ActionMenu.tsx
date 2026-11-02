import React, { useEffect, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface ActionMenuItem {
  key: string;
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  title?: string;
  danger?: boolean;
  dividerBefore?: boolean;
}

interface ActionMenuProps {
  label?: string;
  icon?: React.ReactNode;
  items: ActionMenuItem[];
  align?: 'left' | 'right';
  className?: string;
}

export const ActionMenu: React.FC<ActionMenuProps> = ({
  label = 'Diğer İşlemler',
  icon,
  items,
  align = 'right',
  className,
}) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className={cn('relative', className)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(
          'inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border-2 text-xs font-bold transition-colors',
          open
            ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
            : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-600 hover:text-indigo-600',
        )}
      >
        {icon ?? <MoreHorizontal className="w-4 h-4" />}
        <span>{label}</span>
      </button>
      {open && (
        <div
          role="menu"
          className={cn(
            'absolute z-50 mt-1.5 min-w-[260px] rounded-xl border border-slate-200 bg-white shadow-xl shadow-slate-200/60 py-1.5 no-print',
            align === 'right' ? 'right-0' : 'left-0',
          )}
        >
          {items.map((item) => (
            <React.Fragment key={item.key}>
              {item.dividerBefore && <div className="my-1.5 border-t border-slate-100" />}
              <button
                type="button"
                role="menuitem"
                disabled={item.disabled}
                title={item.title}
                onClick={() => {
                  setOpen(false);
                  item.onClick();
                }}
                className={cn(
                  'w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-[12px] font-semibold transition-colors',
                  item.disabled
                    ? 'text-slate-300 cursor-not-allowed'
                    : item.danger
                      ? 'text-rose-700 hover:bg-rose-50'
                      : 'text-slate-700 hover:bg-slate-50',
                )}
              >
                {item.icon}
                <span className="flex-1">{item.label}</span>
              </button>
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
};
