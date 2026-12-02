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
    <Card className="border-amber-500/30 bg-[#0A172E]">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono text-amber-400">
              <span>SIMULATED DATA</span>
              <span aria-hidden="true">·</span>
              <span>HACKATHON DEMO CONTROLLER</span>
            </div>
            <CardTitle className="mt-1">Interactive Cold-Chain Scenario Simulator</CardTitle>
          </div>

          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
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
        {/* Instant Judge Scenario Triggers */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5">
          <Button
            variant="outline"
            size="sm"
            className="justify-start border-emerald-500/30 hover:border-emerald-400/60 hover:bg-emerald-500/10 text-emerald-300"
            onClick={() => triggerScenario('SCENARIO_1_NORMAL')}
          >
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            <span className="truncate">1. Normal (5.0°C)</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="justify-start border-amber-500/30 hover:border-amber-400/60 hover:bg-amber-500/10 text-amber-300"
            onClick={() => triggerScenario('SCENARIO_2_WARNING')}
          >
            <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
            <span className="truncate">2. Warning (7.7°C)</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="justify-start border-red-500/30 hover:border-red-400/60 hover:bg-red-500/10 text-red-300"
            onClick={() => triggerScenario('SCENARIO_3_CRITICAL_HIGH')}
          >
            <Flame className="h-4 w-4 text-red-400 shrink-0" />
            <span className="truncate">3. High Excursion (9.5°C)</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="justify-start border-red-500/30 hover:border-red-400/60 hover:bg-red-500/10 text-red-300"
            onClick={() => triggerScenario('SCENARIO_4_CRITICAL_LOW')}
          >
            <Snowflake className="h-4 w-4 text-red-400 shrink-0" />
            <span className="truncate">4. Cold Excursion (0.5°C)</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="justify-start border-slate-500/40 hover:border-slate-400 hover:bg-slate-700/20 text-slate-300"
            onClick={() => triggerScenario('SCENARIO_5_SENSOR_ERROR')}
          >
            <WifiOff className="h-4 w-4 text-slate-400 shrink-0" />
            <span className="truncate">5. Sensor Disconnected</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="justify-start border-cyan-500/30 hover:border-cyan-400/60 hover:bg-cyan-500/10 text-cyan-200"
            onClick={() => {
              if (activeDevice?.gps_module_connected) {
                triggerScenario('SCENARIO_GPS_LOST');
              } else if (activeDevice) {
                sendDeviceCommand(activeDevice.id, 'TOGGLE_GPS');
              }
            }}
          >
            <Navigation className="h-4 w-4 text-cyan-400 shrink-0" />
            <span className="truncate">
              {activeDevice?.gps_module_connected ? '6. Simulate GPS Loss' : '6. Restore GPS Fix'}
            </span>
          </Button>
        </div>

        {!compact && (
          <div className="flex flex-col lg:flex-row lg:items-center gap-4 pt-2 border-t border-[#1E3356]">
            <div className="flex-1 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Manual Simulated Probe Temperature</span>
                <span className="font-mono font-semibold text-cyan-300 tabular-nums">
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
                <ArrowUp className="h-3.5 w-3.5 text-amber-400" />
                Simulate Rise (+0.8°C)
              </Button>
              <Button size="sm" variant="secondary" onClick={() => triggerScenario('FALL')}>
                <ArrowDown className="h-3.5 w-3.5 text-cyan-400" />
                Simulate Fall (-0.8°C)
              </Button>
              <Button size="sm" variant="ghost" onClick={() => triggerScenario('SCENARIO_1_NORMAL')}>
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </Button>
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Activity className="h-3.5 w-3.5 text-amber-400 shrink-0" />
          <span>
            Mode A active readings are explicitly marked SIMULATED DATA and do not represent physical cargo probe telemetry until Live IoT Mode receives ESP32 HTTP packets.
          </span>
        </div>
      </CardContent>
    </Card>
  );
};
