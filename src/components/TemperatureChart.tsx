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

  const minTemp = medicine?.min_temperature ?? 2.0;
  const maxTemp = medicine?.max_temperature ?? 8.0;
  const margin = medicine?.warning_margin ?? 0.5;
  const lowWarn = Number((minTemp + margin).toFixed(2));
  const highWarn = Number((maxTemp - margin).toFixed(2));

  const filteredData = useMemo(() => {
    const now = Date.now();
    const cutoffMs =
      range === '1H' ? 3_600_000 : range === '6H' ? 21_600_000 : 86_400_000;

    return readings
      .filter((r) => {
        const ts = Date.parse(r.recorded_at);
        return Number.isFinite(ts) && now - ts <= cutoffMs;
      })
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
  }, [readings, range]);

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
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 bg-cyan-400 inline-block" />
              Measured Temp
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 border-t border-dashed border-red-400 inline-block" />
              Critical Limits ({minTemp.toFixed(1)}°C / {maxTemp.toFixed(1)}°C)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 border-t border-dotted border-amber-400 inline-block" />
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
          className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#1E3356] bg-[#071021] text-sm text-slate-400"
        >
          <p className="font-medium text-slate-300">No temperature readings recorded in this window</p>
          <p className="text-xs text-slate-500 mt-1">
            Switch time filter or wait for incoming ESP32 / demo telemetry packets.
          </p>
        </div>
      ) : (
        <div style={{ width: '100%', height }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={filteredData} margin={{ top: 10, right: 16, left: -8, bottom: 4 }}>
              <CartesianGrid stroke="#162947" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="shortTime"
                stroke="#64748B"
                tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                minTickGap={28}
              />
              <YAxis
                domain={yBounds}
                stroke="#64748B"
                tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                tickFormatter={(val: number) => `${val}°`}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#071021',
                  borderColor: '#1E3356',
                  borderRadius: '8px',
                  fontSize: '12px',
                  color: '#E2E8F0',
                }}
                labelStyle={{ color: '#94A3B8', fontFamily: 'JetBrains Mono', marginBottom: '4px' }}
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
              <ReferenceArea y1={minTemp} y2={maxTemp} fill="#10B981" fillOpacity={0.05} />

              {/* Critical Min / Max limits */}
              <ReferenceLine
                y={maxTemp}
                stroke="#EF4444"
                strokeDasharray="5 4"
                strokeWidth={1.5}
                label={{ value: `Max ${maxTemp.toFixed(1)}°C`, position: 'insideTopRight', fill: '#F87171', fontSize: 10 }}
              />
              <ReferenceLine
                y={minTemp}
                stroke="#EF4444"
                strokeDasharray="5 4"
                strokeWidth={1.5}
                label={{ value: `Min ${minTemp.toFixed(1)}°C`, position: 'insideBottomRight', fill: '#F87171', fontSize: 10 }}
              />

              {/* Warning margin lines */}
              <ReferenceLine y={highWarn} stroke="#F59E0B" strokeDasharray="2 3" strokeWidth={1} />
              <ReferenceLine y={lowWarn} stroke="#F59E0B" strokeDasharray="2 3" strokeWidth={1} />

              <Line
                type="monotone"
                dataKey="temperature"
                stroke="#06B6D4"
                strokeWidth={2.5}
                dot={false}
                activeDot={{ r: 5, fill: '#22D3EE', stroke: '#060D1A', strokeWidth: 2 }}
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
