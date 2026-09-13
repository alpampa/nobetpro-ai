import React from 'react';
import { cn } from '../../lib/utils';

export interface BarDatum {
  label: string;
  value: number;
  /** Etiketin altında küçük açıklama (ör. branş) */
  sublabel?: string;
  /** Vurgulu çubuk (ör. en yüksek yük) */
  highlight?: boolean;
  /** Bu çubuk için özel renk sınıfı (ör. 'bg-amber-400') */
  colorClass?: string;
}

interface BarChartProps {
  data: BarDatum[];
  /** Ölçek için üst sınır; verilmezse en büyük değer kullanılır */
  max?: number;
  valueSuffix?: string;
  emptyText?: string;
  /** Etiket sütunu genişliği */
  labelWidthClass?: string;
  className?: string;
}

/**
 * Yatay çubuk grafiği — bağımlılık yok, saf CSS.
 * Rapor tablolarının yanında görsel dağılım sağlar.
 */
export const BarChart: React.FC<BarChartProps> = ({
  data,
  max,
  valueSuffix = '',
  emptyText = 'Gösterilecek veri yok.',
  labelWidthClass = 'w-40',
  className,
}) => {
  if (data.length === 0) {
    return <p className="text-sm text-slate-400 text-center py-6">{emptyText}</p>;
  }

  const scaleMax = Math.max(1, max ?? Math.max(...data.map((d) => d.value)));

  return (
    <div className={cn('space-y-2.5', className)}>
      {data.map((d, i) => (
        <div key={`${d.label}-${i}`} className="flex items-center gap-3">
          <div className={cn('shrink-0', labelWidthClass)}>
            <p className="text-xs font-bold text-slate-800 truncate" title={d.label}>
              {d.label}
            </p>
            {d.sublabel && (
              <p className="text-[10px] text-slate-400 truncate" title={d.sublabel}>
                {d.sublabel}
              </p>
            )}
          </div>

          <div className="flex-1 h-2.5 rounded-full bg-slate-100 overflow-hidden">
            <div
              className={cn(
                'h-full rounded-full bar-grow',
                d.colorClass ?? (d.highlight ? 'bg-amber-400' : 'bg-indigo-500')
              )}
              style={{ width: `${scaleMax > 0 ? Math.min(100, (d.value / scaleMax) * 100) : 0}%` }}
            />
          </div>

          <div className="w-16 shrink-0 text-right">
            <span className="text-xs font-black text-slate-800 tabular">{d.value}</span>
            {valueSuffix && <span className="text-[10px] text-slate-400"> {valueSuffix}</span>}
          </div>
        </div>
      ))}
    </div>
  );
};
