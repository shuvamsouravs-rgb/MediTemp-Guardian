import React, { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { MedicineProfile, TemperatureReading } from '@/shared/safety';
import { Tabs, TabsList, TabsTrigger } from '@/src/components/ui/tabs';
import { useTheme } from '@/src/context/ThemeContext';

interface TemperatureChartProps {
  readings: TemperatureReading[];
  medicine: MedicineProfile | null;
  height?: number;
  showTimeFilter?: boolean;
}

type TimeRange = '1H' | '6H' | '24H';

export const TemperatureChart: React.FC<TemperatureChartProps> = ({
  readings,
  medicine,
  height = 300,
  showTimeFilter = true,
}) => {
  const [range, setRange] = useState<TimeRange>('6H');
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const lineColor = isDark ? '#A855F7' : '#4169E1';
  const activeDotFill = isDark ? '#C084FC' : '#7C3AED';
  const activeDotStroke = isDark ? '#07091B' : '#FFFFFF';
  const gridColor = isDark ? '#25224D' : '#E2E8F5';
  const axisTickColor = isDark ? '#94A3B8' : '#172554';
  const tooltipBg = isDark ? '#10122E' : '#FFFFFF';
  const tooltipBorder = isDark ? '#473E8F' : '#C5D5EE';
  const tooltipText = isDark ? '#F1F5F9' : '#172554';

  const minTemp = medicine?.min_temperature ?? 2.0;
  const maxTemp = medicine?.max_temperature ?? 8.0;
  const margin = medicine?.warning_margin ?? 0.5;
  const lowWarn = Number((minTemp + margin).toFixed(2));
  const highWarn = Number((maxTemp - margin).toFixed(2));

  const filteredData = useMemo(() => {
    const now = Date.now();
    const cutoffMs =
      range === '1H' ? 3_600_000 : range === '6H' ? 21_600_000 : 86_400_000;

    return [...readings]
      .filter((r) => {
        const ts = Date.parse(r.recorded_at);
        if (!Number.isFinite(ts)) return false;
        return showTimeFilter ? now - ts <= cutoffMs : true;
      })
      .sort((a, b) => Date.parse(a.recorded_at) - Date.parse(b.recorded_at))
      .map((r) => {
        const d = new Date(r.recorded_at);
        return {
          id: r.id,
          timeLabel: d.toLocaleTimeString('en-IN', {
            timeZone: 'Asia/Kolkata',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
          }),
          shortTime: d.toLocaleTimeString('en-IN', {
            timeZone: 'Asia/Kolkata',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          }),
          temperature: r.temperature,
          status: r.status,
          isSimulated: r.is_simulated,
        };
      });
  }, [readings, range, showTimeFilter]);

  const yBounds = useMemo(() => {
    const temps = filteredData
      .map((d) => d.temperature)
      .filter((t): t is number => t !== null && Number.isFinite(t));
    const minVal = temps.length ? Math.min(...temps, minTemp - 1.5) : minTemp - 2;
    const maxVal = temps.length ? Math.max(...temps, maxTemp + 1.5) : maxTemp + 2;
    return [Math.floor(minVal - 0.5), Math.ceil(maxVal + 0.5)];
  }, [filteredData, minTemp, maxTemp]);

  return (
    <div className="w-full">
      {showTimeFilter && (
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--mt-text-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 inline-block" style={{ backgroundColor: lineColor }} />
              Measured Temp
            </span>
            <span className="inline-flex items-center gap-1.5 dark:hidden">
              <span className="h-2.5 w-2.5 rounded-xs inline-block bg-[#0D9488]/25 border border-[#0D9488]/50" />
              Safe Corridor
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 border-t border-dashed border-[#E5484D] dark:border-red-500 inline-block" />
              Critical Limits ({minTemp.toFixed(1)}°C / {maxTemp.toFixed(1)}°C)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 border-t border-dotted border-[#F59E0B] dark:border-amber-500 inline-block" />
              Warning Thresholds
            </span>
          </div>

          <Tabs value={range} onValueChange={(v: string) => setRange(v as TimeRange)}>
            <TabsList>
              <TabsTrigger value="1H">Last 1h</TabsTrigger>
              <TabsTrigger value="6H">Last 6h</TabsTrigger>
              <TabsTrigger value="24H">Last 24h</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      )}

      {filteredData.length === 0 ? (
        <div
          style={{ height }}
          className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[var(--mt-border)] bg-[var(--mt-surface-alt)] text-sm text-[var(--mt-text-muted)]"
        >
          <p className="font-medium text-[var(--mt-text)]">No temperature readings recorded in this window</p>
          <p className="text-xs text-[var(--mt-text-subtle)] mt-1">
            Switch time filter or wait for incoming ESP32 / demo telemetry packets.
          </p>
        </div>
      ) : (
        <div style={{ width: '100%', height }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={filteredData} margin={{ top: 10, right: 16, left: -8, bottom: 4 }}>
              <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="shortTime"
                stroke={axisTickColor}
                tick={{ fill: axisTickColor, fontSize: 11, fontFamily: 'JetBrains Mono' }}
                minTickGap={28}
              />
              <YAxis
                domain={yBounds}
                stroke={axisTickColor}
                tick={{ fill: axisTickColor, fontSize: 11, fontFamily: 'JetBrains Mono' }}
                tickFormatter={(val: number) => `${val}°`}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: tooltipBg,
                  borderColor: tooltipBorder,
                  borderRadius: '8px',
                  fontSize: '12px',
                  color: tooltipText,
                  boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
                }}
                labelStyle={{ color: axisTickColor, fontFamily: 'JetBrains Mono', marginBottom: '4px' }}
                formatter={(value: unknown) => {
                  const num = typeof value === 'number' ? `${value.toFixed(1)} °C` : 'Sensor Error';
                  return [num, 'Temperature'];
                }}
                labelFormatter={(_, payload) => {
                  const item = payload?.[0]?.payload as { timeLabel?: string; isSimulated?: boolean } | undefined;
                  if (!item) return '';
                  return `${item.timeLabel}${item.isSimulated ? ' · SIMULATED' : ' · LIVE ESP32'}`;
                }}
              />

              {/* Subtle safe corridor shading */}
              <ReferenceArea
                y1={minTemp}
                y2={maxTemp}
                fill={isDark ? '#10B981' : '#0D9488'}
                fillOpacity={isDark ? 0.06 : 0.09}
              />

              {/* Critical Min / Max limits */}
              <ReferenceLine
                y={maxTemp}
                stroke={isDark ? '#EF4444' : '#E5484D'}
                strokeDasharray="5 4"
                strokeWidth={1.5}
                label={{
                  value: `Max ${maxTemp.toFixed(1)}°C`,
                  position: 'insideTopRight',
                  fill: isDark ? '#F87171' : '#E5484D',
                  fontSize: 10,
                }}
              />
              <ReferenceLine
                y={minTemp}
                stroke={isDark ? '#EF4444' : '#E5484D'}
                strokeDasharray="5 4"
                strokeWidth={1.5}
                label={{
                  value: `Min ${minTemp.toFixed(1)}°C`,
                  position: 'insideBottomRight',
                  fill: isDark ? '#F87171' : '#E5484D',
                  fontSize: 10,
                }}
              />

              {/* Warning margin lines */}
              <ReferenceLine y={highWarn} stroke="#F59E0B" strokeDasharray="2 3" strokeWidth={1} />
              <ReferenceLine y={lowWarn} stroke="#F59E0B" strokeDasharray="2 3" strokeWidth={1} />

              <Line
                type="monotone"
                dataKey="temperature"
                stroke={lineColor}
                strokeWidth={2.7}
                dot={false}
                activeDot={{ r: 5, fill: activeDotFill, stroke: activeDotStroke, strokeWidth: 2 }}
                connectNulls={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
};
