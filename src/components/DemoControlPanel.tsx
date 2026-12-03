import React, { useState, useEffect } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Flame,
  Navigation,
  RotateCcw,
  Snowflake,
  WifiOff,
} from 'lucide-react';
import { useMediTemp } from '@/src/context/MediTempContext';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card';
import { Slider } from '@/src/components/ui/slider';
import { Switch } from '@/src/components/ui/switch';

export const DemoControlPanel: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { state, activeDevice, activeMedicine, triggerScenario, setDemoTemperature, sendDeviceCommand, updateSettings } =
    useMediTemp();
  const isDemo = state?.settings.operation_mode === 'DEMO';
  const currentTemp = activeDevice?.current_temperature ?? 5.0;
  const [sliderVal, setSliderVal] = useState<number>(currentTemp);

  useEffect(() => {
    if (activeDevice?.current_temperature !== null && activeDevice?.current_temperature !== undefined) {
      setSliderVal(activeDevice.current_temperature);
    }
  }, [activeDevice?.current_temperature]);

  const minRange = (activeMedicine?.min_temperature ?? 2) - 5;
  const maxRange = (activeMedicine?.max_temperature ?? 8) + 7;

  return (
    <Card className="border-[#FCD4AF] bg-[#FFF9F0]/90 dark:border-amber-500/40 dark:bg-[var(--mt-surface)]">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono text-[#D97706] dark:text-amber-400">
              <span>SIMULATED DATA</span>
              <span aria-hidden="true">·</span>
              <span>COLD-CHAIN SCENARIO SIMULATOR</span>
            </div>
            <CardTitle className="mt-1">Interactive Cold-Chain Scenario Simulator</CardTitle>
          </div>

          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 text-xs text-[var(--mt-text)] cursor-pointer">
              <Switch
                checked={Boolean(state?.settings.demo_auto_drift)}
                onCheckedChange={(checked) => updateSettings({ demo_auto_drift: checked })}
              />
              <span>Auto Thermal Drift</span>
            </label>

            {!isDemo && (
              <Button
                size="sm"
                variant="warning"
                onClick={() => updateSettings({ operation_mode: 'DEMO' })}
              >
                Switch to Demo Mode
              </Button>
            )}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5">
          <Button
            variant="outline"
            size="sm"
            className="justify-start bg-[#E3F8EE]/85 border-[#A7E8CB] hover:bg-[#D4F4E4] text-emerald-800 dark:bg-transparent dark:border-emerald-500/40 dark:hover:border-emerald-500 dark:hover:bg-emerald-500/10 dark:text-emerald-300"
            onClick={() => triggerScenario('SCENARIO_1_NORMAL')}
          >
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="truncate">1. Normal (5.0°C)</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="justify-start bg-[#FFF0E3]/85 border-[#FCD4AF] hover:bg-[#FFE3CC] text-[#B45309] dark:bg-transparent dark:border-amber-500/40 dark:hover:border-amber-500 dark:hover:bg-amber-500/10 dark:text-amber-300"
            onClick={() => triggerScenario('SCENARIO_2_WARNING')}
          >
            <AlertTriangle className="h-4 w-4 text-[#F59E0B] dark:text-amber-400 shrink-0" />
            <span className="truncate">2. Warning (7.7°C)</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="justify-start bg-[#FEECEC]/85 border-[#F8B8BA] hover:bg-[#FADADB] text-[#E5484D] dark:bg-transparent dark:border-red-500/40 dark:hover:border-red-500 dark:hover:bg-red-500/10 dark:text-red-300"
            onClick={() => triggerScenario('SCENARIO_3_CRITICAL_HIGH')}
          >
            <Flame className="h-4 w-4 text-[#E5484D] dark:text-red-400 shrink-0" />
            <span className="truncate">3. High Excursion (9.5°C)</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="justify-start bg-[#FEECEC]/85 border-[#F8B8BA] hover:bg-[#FADADB] text-[#E5484D] dark:bg-transparent dark:border-red-500/40 dark:hover:border-red-500 dark:hover:bg-red-500/10 dark:text-red-300"
            onClick={() => triggerScenario('SCENARIO_4_CRITICAL_LOW')}
          >
            <Snowflake className="h-4 w-4 text-[#E5484D] dark:text-red-400 shrink-0" />
            <span className="truncate">4. Cold Excursion (0.5°C)</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="justify-start bg-[#F0EBFF]/85 border-[#D3C4FF] hover:bg-[#E4DCFF] text-[#172554] dark:bg-transparent dark:border-slate-400/50 dark:hover:border-slate-500 dark:hover:bg-slate-500/10 dark:text-[var(--mt-text)]"
            onClick={() => triggerScenario('SCENARIO_5_SENSOR_ERROR')}
          >
            <WifiOff className="h-4 w-4 text-violet-600 dark:text-[var(--mt-text-muted)] shrink-0" />
            <span className="truncate">5. Sensor Disconnected</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="justify-start bg-[#EAF4FF]/85 border-[#BBD9FF] hover:bg-[#DAE9FF] text-[#4169E1] dark:bg-transparent dark:border-violet-500/40 dark:hover:bg-[var(--mt-accent-soft)] dark:text-[var(--mt-accent-text)]"
            onClick={() => {
              if (activeDevice?.gps_module_connected) {
                triggerScenario('SCENARIO_GPS_LOST');
              } else if (activeDevice) {
                sendDeviceCommand(activeDevice.id, 'TOGGLE_GPS');
              }
            }}
          >
            <Navigation className="h-4 w-4 text-[#4169E1] dark:text-[var(--mt-accent)] shrink-0" />
            <span className="truncate">
              {activeDevice?.gps_module_connected ? '6. Simulate GPS Loss' : '6. Restore GPS Fix'}
            </span>
          </Button>
        </div>

        {!compact && (
          <div className="flex flex-col lg:flex-row lg:items-center gap-4 pt-2 border-t border-[var(--mt-border)]">
            <div className="flex-1 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--mt-text-muted)]">Manual Simulated Probe Temperature</span>
                <span className="font-mono font-semibold text-[var(--mt-accent-text)] tabular-nums">
                  {sliderVal.toFixed(1)} °C
                </span>
              </div>
              <Slider
                value={[sliderVal]}
                min={minRange}
                max={maxRange}
                step={0.1}
                onValueChange={(vals) => setSliderVal(vals[0])}
                onValueCommit={(vals) => setDemoTemperature(vals[0])}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button size="sm" variant="secondary" onClick={() => triggerScenario('RISE')}>
                <ArrowUp className="h-3.5 w-3.5 text-amber-500" />
                Simulate Rise (+0.8°C)
              </Button>
              <Button size="sm" variant="secondary" onClick={() => triggerScenario('FALL')}>
                <ArrowDown className="h-3.5 w-3.5 text-[#4169E1] dark:text-violet-400" />
                Simulate Fall (-0.8°C)
              </Button>
              <Button size="sm" variant="ghost" onClick={() => triggerScenario('SCENARIO_1_NORMAL')}>
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </Button>
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 text-xs text-[var(--mt-text-muted)]">
          <Activity className="h-3.5 w-3.5 text-amber-500 shrink-0" />
          <span>
            Mode A active readings are explicitly marked SIMULATED DATA and do not represent physical cargo probe telemetry until Live IoT Mode receives ESP32 HTTP packets.
          </span>
        </div>
      </CardContent>
    </Card>
  );
};
