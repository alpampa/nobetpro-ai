import React from 'react';
import { cn } from '../../lib/utils';

export interface DonutSlice {
  label: string;
  value: number;
  /** Tailwind renk sınıfı yerine doğrudan renk (SVG stroke için) */
  color?: string;
}

interface DonutChartProps {
  data: DonutSlice[];
  size?: number;
  thickness?: number;
  centerValue?: string;
  centerLabel?: string;
  /** Sağda açıklama listesi göster */
  showLegend?: boolean;
  className?: string;
}

/** Tema ile uyumlu varsayılan renk paleti */
const PALETTE = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#f43f5e', '#8b5cf6', '#14b8a6', '#f97316'];

/**
 * Halka (donut) grafiği — bağımlılık yok, saf SVG.
 * Alan/birim dağılımı gibi oransal veriler için kullanılır.
 */
export const DonutChart: React.FC<DonutChartProps> = ({
  data,
  size = 168,
  thickness = 22,
  centerValue,
  centerLabel,
  showLegend = true,
  className,
}) => {
  const total = data.reduce((s, d) => s + d.value, 0);
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;

  let accumulated = 0;

  return (
    <div className={cn('flex flex-wrap items-center gap-6', className)}>
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Dağılım grafiği">
          {/* Zemin halkası */}
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke="#f1f5f9"
            strokeWidth={thickness}
          />

          {total > 0 &&
            data.map((d, i) => {
              const fraction = d.value / total;
              const dash = fraction * circumference;
              const offset = accumulated;
              accumulated += dash;
              return (
                <circle
                  key={`${d.label}-${i}`}
                  cx={center}
                  cy={center}
                  r={radius}
                  fill="none"
                  stroke={d.color || PALETTE[i % PALETTE.length]}
                  strokeWidth={thickness}
                  strokeDasharray={`${dash} ${circumference - dash}`}
                  strokeDashoffset={-offset}
                  strokeLinecap="butt"
                  transform={`rotate(-90 ${center} ${center})`}
                />
              );
            })}
        </svg>

        {(centerValue || centerLabel) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            {centerValue && (
              <span className="text-xl font-black text-slate-900 leading-none tabular">{centerValue}</span>
            )}
            {centerLabel && (
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mt-1">
                {centerLabel}
              </span>
            )}
          </div>
        )}
      </div>

      {showLegend && data.length > 0 && (
        <ul className="flex-1 min-w-[160px] space-y-2">
          {data.map((d, i) => {
            const pct = total > 0 ? Math.round((d.value / total) * 100) : 0;
            return (
              <li key={`${d.label}-legend-${i}`} className="flex items-center gap-2.5">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: d.color || PALETTE[i % PALETTE.length] }}
                />
                <span className="flex-1 text-xs font-semibold text-slate-700 truncate" title={d.label}>
                  {d.label}
                </span>
                <span className="text-xs font-bold text-slate-900 tabular">{d.value}</span>
                <span className="text-[10px] text-slate-400 tabular w-9 text-right">%{pct}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
