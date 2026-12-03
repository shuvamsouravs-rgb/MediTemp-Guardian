import React, { useState } from 'react';
import { toast } from 'sonner';
import {
  Bell,
  Check,
  Copy,
  Cpu,
  KeyRound,
  Monitor,
  Navigation,
  Power,
  RefreshCw,
  Settings2,
  Thermometer,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useMediTemp, ClientDeviceRecord } from '@/src/context/MediTempContext';
import { formatISTTime } from '@/shared/northeast';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog';
import { Input } from '@/src/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/src/components/ui/tabs';

export const DevicesPage: React.FC = () => {
  const { state, currentUser, sendDeviceCommand, rotateDeviceToken, updateDevice } = useMediTemp();
  const [issuedToken, setIssuedToken] = useState<{ deviceId: string; token: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [editingDevice, setEditingDevice] = useState<ClientDeviceRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editFirmware, setEditFirmware] = useState('');

  const isAdmin = currentUser?.role === 'admin';

  const handleRotateToken = async (deviceId: string) => {
    try {
      const token = await rotateDeviceToken(deviceId);
      if (token) {
        setIssuedToken({ deviceId, token });
        setCopied(false);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Admin role required to rotate device token');
    }
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success('Copied to clipboard');
    } catch {
      toast.error('Copy failed');
    }
  };

  const openEditDevice = (dev: ClientDeviceRecord) => {
    setEditingDevice(dev);
    setEditName(dev.device_name);
    setEditFirmware(dev.firmware_version);
  };

  const saveDeviceEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDevice) return;
    try {
      await updateDevice(editingDevice.id, {
        device_name: editName,
        firmware_version: editFirmware,
      });
      setEditingDevice(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Admin role required to edit device');
    }
  };

  const baseOrigin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';

  const arduinoSketch = `#include <WiFi.h>
#include <HTTPClient.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <TinyGPSPlus.h>

// DS18B20 Temperature Probe (GPIO 4) + NEO-6M GPS UART2 (RX=16, TX=17)
#define ONE_WIRE_BUS 4
OneWire oneWire(ONE_WIRE_BUS);
DallasTemperature sensors(&oneWire);
Adafruit_SSD1306 oled(128, 64, &Wire, -1);
TinyGPSPlus gps;
HardwareSerial gpsSerial(2);

const int BUZZER_PIN    = 25;
const int RED_LED_PIN   = 26;
const int GREEN_LED_PIN = 27;
const int ACK_BTN_PIN   = 14; // Driver physical cabin ack button (INPUT_PULLUP)
const int SHP_BTN_PIN   = 12; // Cycle active shipment / medicine profile on OLED

const char* BASE_URL   = "${baseOrigin}";
const char* DEVICE_ID  = "MTG-ESP32-001";
const char* TOKEN      = "<PASTE_TOKEN_FROM_ROTATE_TOKEN>";

String shipmentCodes[] = {"SHP-2026-408", "SHP-2026-415"};
String medicineIds[]   = {"med-covishield", "med-hepb"};
int selectedIdx = 0;

float safeMinC = 2.0, safeMaxC = 8.0, warnMarginC = 0.5;
bool alarmActive = false, alarmAcknowledged = false;
unsigned long lastAlarmBeepMs = 0, lastPostMs = 0;
const unsigned long ALARM_REPEAT_MS = 20000UL; // 20s to 120s (20000UL - 120000UL) configurable repeat buzzer
const unsigned long TELEMETRY_MS    = 5000UL;

struct BufferedReading { float tempC; double lat; double lng; bool gpsFix; };
BufferedReading offlineRing[40];
int offlineCount = 0;

void updateOled(float tempC, const String& statusLabel, const String& netLabel) {
  oled.clearDisplay();
  oled.setTextSize(1);
  oled.setTextColor(SSD1306_WHITE);
  oled.setCursor(0, 0);
  oled.printf("%s | %s\\n", shipmentCodes[selectedIdx].c_str(), netLabel.c_str());
  oled.setTextSize(2);
  oled.setCursor(0, 16);
  oled.printf("%.1f C\\n", tempC);
  oled.setTextSize(1);
  oled.setCursor(0, 40);
  oled.printf("Status: %s\\n", statusLabel.c_str());
  oled.printf("Safe: %.1f..%.1f C", safeMinC, safeMaxC);
  oled.display();
}

void setup() {
  Serial.begin(115200);
  gpsSerial.begin(9600, SERIAL_8N1, 16, 17);
  sensors.begin();
  oled.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  pinMode(BUZZER_PIN, OUTPUT);
  pinMode(RED_LED_PIN, OUTPUT);
  pinMode(GREEN_LED_PIN, OUTPUT);
  pinMode(ACK_BTN_PIN, INPUT_PULLUP);
  pinMode(SHP_BTN_PIN, INPUT_PULLUP);
}

void loop() {
  while (gpsSerial.available() > 0) gps.encode(gpsSerial.read());
  unsigned long now = millis();

  if (digitalRead(SHP_BTN_PIN) == LOW) {
    selectedIdx = (selectedIdx + 1) % 2;
    delay(250);
  }

  // Non-blocking repeating buzzer (20s-2 min) until acknowledged
  if (alarmActive && !alarmAcknowledged) {
    if (now - lastAlarmBeepMs >= ALARM_REPEAT_MS || lastAlarmBeepMs == 0) {
      lastAlarmBeepMs = now;
      tone(BUZZER_PIN, 2400, 600);
    }
  } else {
    noTone(BUZZER_PIN);
  }

  // Physical cabin Acknowledge button
  if (digitalRead(ACK_BTN_PIN) == LOW && alarmActive && !alarmAcknowledged) {
    alarmAcknowledged = true;
    noTone(BUZZER_PIN);
    if (WiFi.status() == WL_CONNECTED) {
      HTTPClient http;
      http.begin(String(BASE_URL) + "/api/esp32/ack");
      http.addHeader("Content-Type", "application/json");
      http.addHeader("X-Device-Token", TOKEN);
      http.POST(String("{\\"device_id\\":\\"") + DEVICE_ID + "\\",\\"acknowledged_by\\":\\"Cabin Ack Button\\"}");
      http.end();
    }
  }

  if (now - lastPostMs >= TELEMETRY_MS) {
    lastPostMs = now;
    sensors.requestTemperatures();
    float tempC = sensors.getTempCByIndex(0);
    bool probeOk = tempC > -55.0 && tempC < 125.0;
    bool isCrit = probeOk && (tempC < safeMinC || tempC > safeMaxC);
    bool isWarn = probeOk && !isCrit && (tempC <= safeMinC + warnMarginC || tempC >= safeMaxC - warnMarginC);
    String st = !probeOk ? "SENSOR_ERROR" : isCrit ? "CRITICAL" : isWarn ? "WARNING" : "SAFE";

    alarmActive = isCrit;
    if (!isCrit) alarmAcknowledged = false;
    digitalWrite(RED_LED_PIN, isCrit ? HIGH : LOW);
    digitalWrite(GREEN_LED_PIN, (!isCrit && probeOk) ? HIGH : LOW);

    bool wifiOk = (WiFi.status() == WL_CONNECTED);
    String oledMsg = String("OLED: ") + shipmentCodes[selectedIdx] + " " + String(tempC, 1) + "C [" + st + "]";
    updateOled(tempC, st, wifiOk ? "ONLINE" : "OFFLINE");

    if (wifiOk) {
      HTTPClient http;
      http.begin(String(BASE_URL) + "/api/esp32/telemetry");
      http.addHeader("Content-Type", "application/json");
      http.addHeader("X-Device-Token", TOKEN);
      String body = String("{\\"device_id\\":\\"") + DEVICE_ID +
        "\\",\\"shipment_id\\":\\"" + shipmentCodes[selectedIdx] +
        "\\",\\"medicine_id\\":\\"" + medicineIds[selectedIdx] +
        "\\",\\"temperature\\":" + String(tempC, 2) +
        ",\\"sensor_connected\\":" + (probeOk ? "true" : "false") +
        ",\\"oled_status\\":\\"" + oledMsg +
        "\\",\\"network_status\\":\\"4G_WIFI_OK\\"" +
        ",\\"gps\\":{\\"latitude\\":" + String(gps.location.lat(), 6) +
        ",\\"longitude\\":" + String(gps.location.lng(), 6) +
        ",\\"gps_fix\\":" + (gps.location.isValid() ? "true" : "false") +
        "},\\"alarm\\":{\\"active\\":" + (alarmActive ? "true" : "false") +
        ",\\"acknowledged\\":" + (alarmAcknowledged ? "true" : "false") + "}}";
      http.POST(body);
      http.end();
    } else if (offlineCount < 40) {
      offlineRing[offlineCount++] = { tempC, gps.location.lat(), gps.location.lng(), gps.location.isValid() };
    }
  }
}`;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold font-display text-[var(--mt-text)]">
          ESP32 + OLED + NEO-6M GPS Device Management &amp; IoT API
        </h2>
        <p className="text-sm text-[var(--mt-text-muted)]">
          Control physical ESP32 hardware indicators, inspect OLED &amp; UART GPS links, and configure HTTP telemetry + offline batch endpoints.
        </p>
      </div>

      {/* Device Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {state?.devices.map((dev) => {
          const statusColor =
            dev.connection_status === 'ONLINE'
              ? 'text-emerald-600 dark:text-emerald-400'
              : dev.connection_status === 'DATA_STALE'
              ? 'text-amber-600 dark:text-amber-400'
              : 'text-red-600 dark:text-red-400';

          const gps = dev.last_gps;
          const gpsStatusLabel = !gps
            ? dev.gps_module_connected
              ? 'WAITING FIX'
              : 'DISCONNECTED'
            : gps.gps_status === 'LIVE'
            ? gps.is_simulated
              ? 'SIMULATED GPS'
              : 'LIVE GPS'
            : gps.gps_status;
          const gpsStatusColor =
            gps?.gps_status === 'LIVE'
              ? gps.is_simulated
                ? 'text-[var(--mt-accent-text)]'
                : 'text-emerald-600 dark:text-emerald-400'
              : gps?.gps_status === 'STALE'
              ? 'text-amber-600 dark:text-amber-400'
              : 'text-red-600 dark:text-red-400';

          return (
            <Card key={dev.id}>
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-mono">
                      <span className="text-[var(--mt-accent-text)] font-semibold">{dev.id}</span>
                      <span className="text-[var(--mt-text-subtle)]">·</span>
                      <span className={statusColor}>{dev.connection_status.replaceAll('_', ' ')}</span>
                    </div>
                    <CardTitle className="mt-1 flex items-center gap-2">
                      <Cpu className="h-4 w-4 text-[var(--mt-accent-text)]" />
                      <span>{dev.device_name}</span>
                    </CardTitle>
                    <CardDescription className="mt-0.5">
                      Firmware {dev.firmware_version} ·{' '}
                      {dev.has_token_configured ? 'Device Token Active' : 'Token Not Provisioned'}
                    </CardDescription>
                  </div>

                  {isAdmin && (
                    <Button size="sm" variant="ghost" onClick={() => openEditDevice(dev)}>
                      <Settings2 className="h-4 w-4" />
                      Settings
                    </Button>
                  )}
                </div>
              </CardHeader>

              <CardContent className="space-y-4 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="rounded-xl dark:rounded-lg bg-[#EAF4FF] dark:bg-[var(--mt-surface-alt)] border border-[#BBD9FF] dark:border-[var(--mt-border)] p-2.5">
                    <p className="text-[var(--mt-text-subtle)]">Current Reading</p>
                    <p className="font-mono text-base font-bold text-[#172554] dark:text-[var(--mt-text)] tabular-nums mt-0.5">
                      {dev.sensor_connected && dev.current_temperature !== null
                        ? `${dev.current_temperature.toFixed(1)} °C`
                        : '—'}
                    </p>
                  </div>
                  <div className="rounded-xl dark:rounded-lg bg-[#FFF9F0] dark:bg-[var(--mt-surface-alt)] border border-[#F3E2C7] dark:border-[var(--mt-border)] p-2.5">
                    <p className="text-[var(--mt-text-subtle)]">IP Address</p>
                    <p className="font-mono text-[var(--mt-text)] mt-1 truncate">{dev.ip_address || 'Unassigned'}</p>
                  </div>
                  <div className="rounded-xl dark:rounded-lg bg-[#F0EBFF] dark:bg-[var(--mt-surface-alt)] border border-[#D3C4FF] dark:border-[var(--mt-border)] p-2.5">
                    <p className="text-[var(--mt-text-subtle)]">Last Seen (IST)</p>
                    <p className="font-mono text-[var(--mt-text)] mt-1 tabular-nums">
                      {dev.last_seen ? formatISTTime(dev.last_seen) : 'Never'}
                    </p>
                  </div>
                </div>

                {/* OLED Display & Network Link Readout */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="rounded-xl dark:rounded-lg bg-[#DDF5F2] dark:bg-[var(--mt-surface-alt)] border border-[#A8E6DF] dark:border-[var(--mt-border)] p-2.5">
                    <span className="text-[var(--mt-text-subtle)] flex items-center gap-1.5 font-medium">
                      <Monitor className="h-3.5 w-3.5 text-[#0F766E] dark:text-[var(--mt-accent-text)]" />
                      SSD1306 OLED Status
                    </span>
                    <p className="font-mono text-[var(--mt-text)] mt-1 truncate">
                      {dev.oled_status || 'Active Telemetry Screen'}
                    </p>
                  </div>
                  <div className="rounded-xl dark:rounded-lg bg-[#FFFFFF] dark:bg-[var(--mt-surface-alt)] border border-[#DCE6F5] dark:border-[var(--mt-border)] p-2.5">
                    <span className="text-[var(--mt-text-subtle)] flex items-center gap-1.5 font-medium">
                      <Wifi className="h-3.5 w-3.5 text-[#4169E1] dark:text-[var(--mt-accent-text)]" />
                      Network Link Status
                    </span>
                    <p className="font-mono text-[var(--mt-text)] mt-1 truncate">
                      {dev.network_status || dev.wifi_status}
                    </p>
                  </div>
                </div>

                {/* UART GPS Module Telemetry */}
                <div className="rounded-xl dark:rounded-lg bg-[#EAF4FF]/65 dark:bg-[var(--mt-surface-alt)] border border-[#BBD9FF] dark:border-[var(--mt-border)] p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--mt-text-subtle)] flex items-center gap-1.5 font-medium">
                      <Navigation className="h-3.5 w-3.5 text-[#4169E1] dark:text-[var(--mt-accent-text)]" />
                      UART GPS Module (NEO-6M)
                    </span>
                    <span className={`font-mono font-semibold ${gpsStatusColor}`}>{gpsStatusLabel}</span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[var(--mt-text)] tabular-nums">
                    <span>
                      {gps ? `${gps.latitude.toFixed(4)}, ${gps.longitude.toFixed(4)}` : 'No coordinates fixed'}
                    </span>
                    <span className="text-[var(--mt-text-subtle)]">
                      {gps
                        ? `${gps.speed_kmh} km/h · ±${gps.accuracy_m}m · ${formatISTTime(
                            dev.last_gps_timestamp ?? gps.recorded_at
                          )}`
                        : '—'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[var(--mt-text-muted)] py-2 border-y border-[var(--mt-border)]">
                  <span className="flex items-center gap-1.5">
                    {dev.connection_status === 'ONLINE' ? (
                      <Wifi className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <WifiOff className="h-3.5 w-3.5 text-[var(--mt-text-subtle)]" />
                    )}
                    {dev.wifi_status}
                    {dev.wifi_rssi !== null ? ` (${dev.wifi_rssi} dBm)` : ''}
                  </span>
                  <span className="font-mono">
                    Probe: {dev.sensor_connected ? 'Connected' : 'Disconnected'} · Repeat:{' '}
                    {dev.alarm_repeat_interval_seconds ?? 20}s
                  </span>
                </div>

                {/* Hardware Test & Connection Controls */}
                <div className="flex flex-wrap gap-2">
                  {dev.connection_status === 'OFFLINE' ? (
                    <Button
                      size="sm"
                      variant="success"
                      onClick={async () => {
                        if (await sendDeviceCommand(dev.id, 'CONNECT')) {
                          toast.success(`Connect command sent to ${dev.id}`);
                        }
                      }}
                    >
                      <Power className="h-3.5 w-3.5" />
                      Connect Device
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        if (await sendDeviceCommand(dev.id, 'DISCONNECT')) {
                          toast.info(`${dev.id} disconnected`);
                        }
                      }}
                    >
                      <Power className="h-3.5 w-3.5 text-red-500" />
                      Disconnect
                    </Button>
                  )}

                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      if (await sendDeviceCommand(dev.id, 'REFRESH')) {
                        toast.success(`Refreshed link for ${dev.id}`);
                      }
                    }}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Refresh
                  </Button>

                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      if (await sendDeviceCommand(dev.id, 'TEST_SENSOR')) {
                        toast.success(`Sensor diagnostic triggered on ${dev.id}`);
                      }
                    }}
                  >
                    <Thermometer className="h-3.5 w-3.5 text-[var(--mt-accent-text)]" />
                    Test Sensor
                  </Button>

                  <Button
                    size="sm"
                    variant={dev.gps_module_connected ? 'secondary' : 'outline'}
                    onClick={async () => {
                      if (await sendDeviceCommand(dev.id, 'TOGGLE_GPS')) {
                        toast.info(`GPS module toggled on ${dev.id}`);
                      }
                    }}
                  >
                    <Navigation className="h-3.5 w-3.5 text-[var(--mt-accent-text)]" />
                    {dev.gps_module_connected ? 'Simulate GPS Loss' : 'Restore GPS'}
                  </Button>

                  <Button
                    size="sm"
                    variant={dev.buzzer_active ? 'destructive' : 'secondary'}
                    onClick={async () => {
                      if (await sendDeviceCommand(dev.id, 'TEST_BUZZER')) {
                        toast.info(`Buzzer toggled on ${dev.id}`);
                      }
                    }}
                  >
                    <Bell className="h-3.5 w-3.5" />
                    {dev.buzzer_active ? 'Stop Buzzer' : 'Test Buzzer'}
                  </Button>

                  <Button
                    size="sm"
                    variant={dev.red_led_active ? 'destructive' : 'secondary'}
                    onClick={async () => {
                      if (await sendDeviceCommand(dev.id, 'TEST_RED_LED')) {
                        toast.info(`Red LED toggled on ${dev.id}`);
                      }
                    }}
                  >
                    Red LED: {dev.red_led_active ? 'ON' : 'OFF'}
                  </Button>

                  <Button
                    size="sm"
                    variant={dev.green_led_active ? 'success' : 'secondary'}
                    onClick={async () => {
                      if (await sendDeviceCommand(dev.id, 'TEST_GREEN_LED')) {
                        toast.info(`Green LED toggled on ${dev.id}`);
                      }
                    }}
                  >
                    Green LED: {dev.green_led_active ? 'ON' : 'OFF'}
                  </Button>

                  {isAdmin ? (
                    <Button size="sm" variant="outline" onClick={() => handleRotateToken(dev.id)}>
                      <KeyRound className="h-3.5 w-3.5 text-amber-500" />
                      {dev.has_token_configured ? 'Rotate Token' : 'Generate Token'}
                    </Button>
                  ) : (
                    <span className="text-[11px] text-[var(--mt-text-subtle)] self-center">
                      Organization Admin role required to rotate tokens.
                    </span>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* ESP32 HTTP API Integration Guide */}
      <Card>
        <CardHeader>
          <CardTitle>ESP32 Wi-Fi / 4G HTTP Integration Guide (Mode B: Live IoT)</CardTitle>
          <CardDescription>
            Stream DS18B20/DHT22 temperature, SSD1306 OLED status, NEO-6M GPS coordinates, medicine profile sync, {state?.settings.alarm_repeat_interval_seconds ?? 20}s repeating alarms (20s–2m), and offline queued batches.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="endpoints">
            <TabsList>
              <TabsTrigger value="endpoints">API Endpoints</TabsTrigger>
              <TabsTrigger value="payload">JSON Payloads</TabsTrigger>
              <TabsTrigger value="arduino">ESP32 + OLED + GPS + Repeating Alarm Sketch</TabsTrigger>
            </TabsList>

            <TabsContent value="endpoints" className="space-y-3 text-xs">
              <div className="rounded-xl dark:rounded-lg bg-[#EAF4FF]/65 dark:bg-[var(--mt-surface-alt)] border border-[#BBD9FF] dark:border-[var(--mt-border)] p-3 font-mono space-y-2">
                <p>
                  <span className="text-[#4169E1] dark:text-[var(--mt-accent-text)] font-bold">POST</span> {baseOrigin}/api/esp32/telemetry
                </p>
                <p className="text-[var(--mt-text-muted)] font-sans">
                  Ingests temperature + GPS + OLED status + network link + medicine_id, updates excursion tracking, and returns active medicine limits &amp; buzzer state.
                </p>
              </div>
              <div className="rounded-xl dark:rounded-lg bg-[#FEECEC]/70 dark:bg-[var(--mt-surface-alt)] border border-[#F8B8BA] dark:border-[var(--mt-border)] p-3 font-mono space-y-2">
                <p>
                  <span className="text-[#E5484D] dark:text-red-400 font-bold">POST</span> {baseOrigin}/api/esp32/alert
                </p>
                <p className="text-[var(--mt-text-muted)] font-sans">
                  Immediate threshold breach or probe failure report from edge firmware with OLED status and GPS fix.
                </p>
              </div>
              <div className="rounded-xl dark:rounded-lg bg-[#F0EBFF]/70 dark:bg-[var(--mt-surface-alt)] border border-[#D3C4FF] dark:border-[var(--mt-border)] p-3 font-mono space-y-2">
                <p>
                  <span className="text-[#6D28D9] dark:text-[var(--mt-accent-text)] font-bold">POST</span> {baseOrigin}/api/esp32/sync-batch
                </p>
                <p className="text-[var(--mt-text-muted)] font-sans">
                  Uploads buffered readings and local driver hardware acknowledgments recorded during weak-network hill blind spots.
                </p>
              </div>
              <div className="rounded-xl dark:rounded-lg bg-[#E3F8EE]/80 dark:bg-[var(--mt-surface-alt)] border border-[#A7E8CB] dark:border-[var(--mt-border)] p-3 font-mono space-y-2">
                <p>
                  <span className="text-[#0F766E] dark:text-emerald-400 font-bold">GET</span> {baseOrigin}/api/esp32/config?device_id=MTG-ESP32-001
                </p>
                <p className="text-[var(--mt-text-muted)] font-sans">
                  Retrieves assigned shipment, medicine thresholds, regional medicine list, GPS update interval, and warning/alarm repeat interval (20s–2 min).
                </p>
              </div>
              <div className="rounded-xl dark:rounded-lg bg-[#FFF9F0] dark:bg-[var(--mt-surface-alt)] border border-[#F3E2C7] dark:border-[var(--mt-border)] p-3 font-mono space-y-2">
                <p>
                  <span className="text-[#4169E1] dark:text-[var(--mt-accent-text)] font-bold">POST</span> {baseOrigin}/api/esp32/heartbeat &nbsp;|&nbsp;{' '}
                  <span className="text-[#4169E1] dark:text-[var(--mt-accent-text)] font-bold">POST</span> {baseOrigin}/api/esp32/ack
                </p>
                <p className="text-[var(--mt-text-muted)] font-sans">
                  Header required on all ESP32 requests:{' '}
                  <code className="text-amber-700 dark:text-amber-300">X-Device-Token: &lt;generated_token&gt;</code>
                </p>
              </div>
              <p className="text-[var(--mt-text-muted)]">
                Local-network operation: When running on a vehicle Wi-Fi router without internet access, point the ESP32 to{' '}
                <code className="font-mono text-[var(--mt-accent-text)]">{state?.settings.local_network_url}</code>.
              </p>
            </TabsContent>

            <TabsContent value="payload">
              <pre className="rounded-lg bg-[var(--mt-surface-alt)] border border-[var(--mt-border)] p-4 text-xs font-mono text-[var(--mt-text)] overflow-x-auto">
{`// POST /api/esp32/telemetry
// Headers: Content-Type: application/json | X-Device-Token: <YOUR_DEVICE_TOKEN>
{
  "device_id": "MTG-ESP32-001",
  "shipment_id": "SHP-2026-408",
  "selected_shipment_code": "SHP-2026-408",
  "medicine_id": "med-covishield",
  "temperature": 5.4,
  "temperature_status": "SAFE",
  "sensor_connected": true,
  "oled_status": "OLED: SHP-2026-408 5.4C [SAFE]",
  "network_status": "4G_WIFI_OK",
  "gps": {
    "latitude": 25.8742,
    "longitude": 91.8561,
    "accuracy_m": 6.5,
    "speed_kmh": 38.4,
    "heading": 162,
    "gps_fix": true
  },
  "gps_timestamp": "${new Date().toISOString()}",
  "alarm": {
    "active": false,
    "acknowledged": false
  },
  "ip_address": "192.168.1.142",
  "wifi_rssi": -61,
  "timestamp": "${new Date().toISOString()}"
}`}
              </pre>
            </TabsContent>

            <TabsContent value="arduino" className="space-y-2">
              <div className="flex justify-end">
                <Button size="sm" variant="outline" onClick={() => handleCopy(arduinoSketch)}>
                  <Copy className="h-3.5 w-3.5" />
                  Copy Sketch
                </Button>
              </div>
              <pre className="rounded-lg bg-[var(--mt-surface-alt)] border border-[var(--mt-border)] p-4 text-xs font-mono text-[var(--mt-text)] overflow-x-auto">
                {arduinoSketch}
              </pre>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      {/* One-time Token Modal */}
      <Dialog open={Boolean(issuedToken)} onOpenChange={(open) => !open && setIssuedToken(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Device Authentication Token Provisioned</DialogTitle>
            <DialogDescription>
              Copy this token into your ESP32 firmware now. For security, only its SHA-256 hash is stored on the server.
            </DialogDescription>
          </DialogHeader>
          {issuedToken && (
            <div className="space-y-4">
              <div className="rounded-lg bg-[var(--mt-surface-alt)] border border-amber-500/45 p-3 font-mono text-xs text-amber-700 dark:text-amber-300 break-all">
                {issuedToken.token}
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => handleCopy(issuedToken.token)}>
                  {copied ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
                  {copied ? 'Copied' : 'Copy Token'}
                </Button>
                <Button onClick={() => setIssuedToken(null)}>Done</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit Device Settings Modal */}
      <Dialog open={Boolean(editingDevice)} onOpenChange={(open) => !open && setEditingDevice(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Device Settings — {editingDevice?.id}</DialogTitle>
            <DialogDescription>Update hardware display name and firmware label.</DialogDescription>
          </DialogHeader>
          <form onSubmit={saveDeviceEdit} className="space-y-4">
            <div>
              <label className="text-xs font-medium text-[var(--mt-text)] block mb-1">Device Name</label>
              <Input value={editName} onChange={(e) => setEditName(e.target.value)} required />
            </div>
            <div>
              <label className="text-xs font-medium text-[var(--mt-text)] block mb-1">Firmware Version</label>
              <Input value={editFirmware} onChange={(e) => setEditFirmware(e.target.value)} required />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setEditingDevice(null)}>
                Cancel
              </Button>
              <Button type="submit">Save Settings</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};
