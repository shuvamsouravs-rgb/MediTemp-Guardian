import React, { useId } from 'react';
import { SafetyStatus } from '@/shared/safety';
import { useTheme } from '@/src/context/ThemeContext';

interface TemperatureGaugeProps {
  temperature: number | null;
  minTemp: number;
  maxTemp: number;
  warningMargin: number;
  status: SafetyStatus;
  size?: 'md' | 'lg';
}

export const TemperatureGauge: React.FC<TemperatureGaugeProps> = ({
  temperature,
  minTemp,
  maxTemp,
  warningMargin,
  status,
  size = 'md',
}) => {
  const glowId = useId().replace(/:/g, '');
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const span = Math.max(1, maxTemp - minTemp);
  const scaleMin = minTemp - span * 0.45;
  const scaleMax = maxTemp + span * 0.45;
  const totalSpan = scaleMax - scaleMin;

  const toAngle = (val: number) => {
    const clamped = Math.max(scaleMin, Math.min(scaleMax, val));
    const pct = (clamped - scaleMin) / totalSpan;
    return -125 + pct * 250;
  };

  const radius = size === 'lg' ? 118 : 92;
  const strokeWidth = size === 'lg' ? 14 : 11;
  const cx = size === 'lg' ? 145 : 115;
  const cy = size === 'lg' ? 138 : 110;
  const svgWidth = cx * 2;
  const svgHeight = size === 'lg' ? 230 : 184;

  const polarToCartesian = (deg: number, r = radius) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return {
      x: cx + r * Math.cos(rad),
      y: cy + r * Math.sin(rad),
    };
  };

  const describeArc = (startDeg: number, endDeg: number, r = radius) => {
    const clampedEnd = Math.max(startDeg + 0.01, endDeg);
    const start = polarToCartesian(clampedEnd, r);
    const end = polarToCartesian(startDeg, r);
    const largeArcFlag = clampedEnd - startDeg <= 180 ? '0' : '1';
    return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x} ${end.y}`;
  };

  const clampedMargin = Math.min(Math.max(0, warningMargin), span * 0.49);
  const safeStartAngle = toAngle(minTemp + clampedMargin);
  const safeEndAngle = toAngle(maxTemp - clampedMargin);
  const minAngle = toAngle(minTemp);
  const maxAngle = toAngle(maxTemp);
  const currentAngle = temperature !== null ? toAngle(temperature) : null;
  const needlePos = currentAngle !== null ? polarToCartesian(currentAngle, radius) : null;

  const statusColor =
    status === 'SAFE'
      ? '#10B981'
      : status === 'WARNING'
      ? '#F59E0B'
      : status === 'CRITICAL'
      ? (isDark ? '#EF4444' : '#E5484D')
      : '#64748B';

  const glowColor =
    status === 'SAFE'
      ? 'rgba(16, 185, 129, 0.25)'
      : status === 'WARNING'
      ? 'rgba(245, 158, 11, 0.25)'
      : status === 'CRITICAL'
      ? 'rgba(239, 68, 68, 0.35)'
      : 'rgba(100, 116, 139, 0.15)';

  return (
    <div className="relative flex flex-col items-center justify-center select-none">
      <svg
        width={svgWidth}
        height={svgHeight}
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        className="overflow-visible"
        aria-label="Temperature gauge"
      >
        <defs>
          <filter id={glowId} x="-30%" y="-30%" width="160%" height="160%">
            <feDropShadow dx="0" dy="0" stdDeviation="6" floodColor={glowColor} floodOpacity="1" />
          </filter>
        </defs>

        {/* Background full track */}
        <path
          d={describeArc(-125, 125)}
          fill="none"
          stroke={isDark ? '#1E1B4B' : '#EAF4FF'}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />

        {/* Critical cold zone */}
        <path
          d={describeArc(-125, minAngle)}
          fill="none"
          stroke="rgba(239, 68, 68, 0.35)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />

        {/* Critical hot zone */}
        <path
          d={describeArc(maxAngle, 125)}
          fill="none"
          stroke="rgba(239, 68, 68, 0.35)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />

        {/* Warning lower & upper bands */}
        {clampedMargin > 0 && (
          <>
            <path
              d={describeArc(minAngle, safeStartAngle)}
              fill="none"
              stroke="rgba(245, 158, 11, 0.5)"
              strokeWidth={strokeWidth}
            />
            <path
              d={describeArc(safeEndAngle, maxAngle)}
              fill="none"
              stroke="rgba(245, 158, 11, 0.5)"
              strokeWidth={strokeWidth}
            />
          </>
        )}

        {/* Safe core band */}
        <path
          d={describeArc(safeStartAngle, safeEndAngle)}
          fill="none"
          stroke="rgba(16, 185, 129, 0.55)"
          strokeWidth={strokeWidth}
        />

        {/* Active reading arc */}
        {currentAngle !== null && (
          <path
            d={describeArc(-125, currentAngle)}
            fill="none"
            stroke={statusColor}
            strokeWidth={strokeWidth - 4}
            strokeLinecap="round"
            filter={`url(#${glowId})`}
            style={{ transition: 'all 350ms cubic-bezier(0.16, 1, 0.3, 1)' }}
          />
        )}

        {/* Threshold tick marks for Min and Max */}
        {[minAngle, maxAngle].map((ang, i) => {
          const inner = polarToCartesian(ang, radius - strokeWidth / 2 - 4);
          const outer = polarToCartesian(ang, radius + strokeWidth / 2 + 4);
          return (
            <line
              key={i}
              x1={inner.x}
              y1={inner.y}
              x2={outer.x}
              y2={outer.y}
              stroke={isDark ? '#E2E8F0' : '#172554'}
              strokeWidth={2}
              strokeLinecap="round"
            />
          );
        })}

        {/* Animated Indicator Bead */}
        {needlePos && (
          <g style={{ transition: 'transform 350ms cubic-bezier(0.16, 1, 0.3, 1)' }}>
            <circle cx={needlePos.x} cy={needlePos.y} r={9} fill={statusColor} opacity={0.28} />
            <circle cx={needlePos.x} cy={needlePos.y} r={5} fill="#FFFFFF" stroke={statusColor} strokeWidth={2.5} />
          </g>
        )}

        {/* Digital Center Value */}
        <text
          x={cx}
          y={cy - 4}
          textAnchor="middle"
          className="font-mono font-bold fill-[var(--mt-text)] tabular-nums"
          style={{ fontSize: size === 'lg' ? '48px' : '38px' }}
        >
          {temperature !== null ? `${temperature.toFixed(1)}°` : '--.-°'}
        </text>
        <text
          x={cx}
          y={cy + 24}
          textAnchor="middle"
          className="font-mono fill-[var(--mt-text-muted)]"
          style={{ fontSize: size === 'lg' ? '14px' : '12px' }}
        >
          {temperature !== null ? 'CELSIUS (°C)' : 'NO SENSOR SIGNAL'}
        </text>
        <text
          x={cx}
          y={cy + 48}
          textAnchor="middle"
          className="font-sans font-semibold"
          fill={statusColor}
          style={{ fontSize: '12px', letterSpacing: '0.06em' }}
        >
          {status === 'SENSOR_ERROR' ? 'SENSOR ERROR' : status}
        </text>
      </svg>

      {/* Bottom Scale Legend */}
      <div className="flex items-center justify-between w-full max-w-[240px] -mt-3 text-xs font-mono text-[var(--mt-text-muted)] tabular-nums">
        <span>Min {minTemp.toFixed(1)}°C</span>
        <span className="text-[var(--mt-text-subtle)]">·</span>
        <span>Max {maxTemp.toFixed(1)}°C</span>
      </div>
    </div>
  );
};
