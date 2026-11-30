import React, { useState } from 'react';
import { toast } from 'sonner';
import {
  Bell,
  Check,
  Copy,
  Cpu,
  KeyRound,
  Power,
  RefreshCw,
  Settings2,
  Thermometer,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useMediTemp, ClientDeviceRecord } from '@/src/context/MediTempContext';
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
  const { state, sendDeviceCommand, rotateDeviceToken, updateDevice } = useMediTemp();
  const [issuedToken, setIssuedToken] = useState<{ deviceId: string; token: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [editingDevice, setEditingDevice] = useState<ClientDeviceRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editFirmware, setEditFirmware] = useState('');

  const handleRotateToken = async (deviceId: string) => {
    const token = await rotateDeviceToken(deviceId);
    if (token) {
      setIssuedToken({ deviceId, token });
      setCopied(false);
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
    await updateDevice(editingDevice.id, {
      device_name: editName,
      firmware_version: editFirmware,
    });
    setEditingDevice(null);
  };

  const baseOrigin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold font-display text-white">ESP32 Device Management & IoT API</h2>
        <p className="text-sm text-slate-400">
          Control physical ESP32 hardware indicators, verify Wi-Fi sensor status, and configure HTTP telemetry endpoints.
        </p>
      </div>

      {/* Device Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {state?.devices.map((dev) => {
          const statusColor =
            dev.connection_status === 'ONLINE'
              ? 'text-emerald-400'
              : dev.connection_status === 'DATA_STALE'
              ? 'text-amber-400'
              : 'text-red-400';

          return (
            <Card key={dev.id}>
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-mono">
                      <span className="text-cyan-300">{dev.id}</span>
                      <span className="text-slate-500">·</span>
                      <span className={statusColor}>{dev.connection_status.replaceAll('_', ' ')}</span>
                    </div>
                    <CardTitle className="mt-1 flex items-center gap-2">
                      <Cpu className="h-4 w-4 text-cyan-400" />
                      <span>{dev.device_name}</span>
                    </CardTitle>
                    <CardDescription className="mt-0.5">
                      Firmware {dev.firmware_version} · {dev.has_token_configured ? 'Device Token Active' : 'Token Not Provisioned'}
                    </CardDescription>
                  </div>

                  <Button size="sm" variant="ghost" onClick={() => openEditDevice(dev)}>
                    <Settings2 className="h-4 w-4" />
                    Settings
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="space-y-4 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="rounded-lg bg-[#071021] border border-[#1E3356] p-2.5">
                    <p className="text-slate-400">Current Reading</p>
                    <p className="font-mono text-base font-bold text-white tabular-nums mt-0.5">
                      {dev.sensor_connected && dev.current_temperature !== null
                        ? `${dev.current_temperature.toFixed(1)} °C`
                        : '—'}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#071021] border border-[#1E3356] p-2.5">
                    <p className="text-slate-400">IP Address</p>
                    <p className="font-mono text-slate-200 mt-1 truncate">{dev.ip_address || 'Unassigned'}</p>
                  </div>
                  <div className="rounded-lg bg-[#071021] border border-[#1E3356] p-2.5">
                    <p className="text-slate-400">Last Seen</p>
                    <p className="font-mono text-slate-200 mt-1 tabular-nums">
                      {dev.last_seen ? new Date(dev.last_seen).toLocaleTimeString() : 'Never'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-slate-300 py-2 border-y border-[#1E3356]">
                  <span className="flex items-center gap-1.5">
                    {dev.connection_status === 'ONLINE' ? (
                      <Wifi className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <WifiOff className="h-3.5 w-3.5 text-slate-400" />
                    )}
                    {dev.wifi_status}
                    {dev.wifi_rssi !== null ? ` (${dev.wifi_rssi} dBm)` : ''}
                  </span>
                  <span className="font-mono">
                    Probe: {dev.sensor_connected ? 'Connected' : 'Disconnected'}
                  </span>
                </div>

                {/* Hardware Test & Connection Controls */}
                <div className="flex flex-wrap gap-2">
                  {dev.connection_status === 'OFFLINE' ? (
                    <Button
                      size="sm"
                      variant="success"
                      onClick={() => {
                        sendDeviceCommand(dev.id, 'CONNECT');
                        toast.success(`Connect command sent to ${dev.id}`);
                      }}
                    >
                      <Power className="h-3.5 w-3.5" />
                      Connect Device
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        sendDeviceCommand(dev.id, 'DISCONNECT');
                        toast.info(`${dev.id} disconnected`);
                      }}
                    >
                      <Power className="h-3.5 w-3.5 text-red-400" />
                      Disconnect
                    </Button>
                  )}

                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      sendDeviceCommand(dev.id, 'REFRESH');
                      toast.success(`Refreshed link for ${dev.id}`);
                    }}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Refresh
                  </Button>

                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      sendDeviceCommand(dev.id, 'TEST_SENSOR');
                      toast.success(`Sensor diagnostic triggered on ${dev.id}`);
                    }}
                  >
                    <Thermometer className="h-3.5 w-3.5 text-cyan-400" />
                    Test Sensor
                  </Button>

                  <Button
                    size="sm"
                    variant={dev.buzzer_active ? 'destructive' : 'secondary'}
                    onClick={() => {
                      sendDeviceCommand(dev.id, 'TEST_BUZZER');
                      toast.info(`Buzzer toggled on ${dev.id}`);
                    }}
                  >
                    <Bell className="h-3.5 w-3.5" />
                    {dev.buzzer_active ? 'Stop Buzzer' : 'Test Buzzer'}
                  </Button>

                  <Button
                    size="sm"
                    variant={dev.red_led_active ? 'destructive' : 'secondary'}
                    onClick={() => {
                      sendDeviceCommand(dev.id, 'TEST_RED_LED');
                      toast.info(`Red LED toggled on ${dev.id}`);
                    }}
                  >
                    Red LED: {dev.red_led_active ? 'ON' : 'OFF'}
                  </Button>

                  <Button
                    size="sm"
                    variant={dev.green_led_active ? 'success' : 'secondary'}
                    onClick={() => {
                      sendDeviceCommand(dev.id, 'TEST_GREEN_LED');
                      toast.info(`Green LED toggled on ${dev.id}`);
                    }}
                  >
                    Green LED: {dev.green_led_active ? 'ON' : 'OFF'}
                  </Button>

                  <Button size="sm" variant="outline" onClick={() => handleRotateToken(dev.id)}>
                    <KeyRound className="h-3.5 w-3.5 text-amber-400" />
                    {dev.has_token_configured ? 'Rotate Token' : 'Generate Token'}
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* ESP32 HTTP API Integration Guide */}
      <Card>
        <CardHeader>
          <CardTitle>ESP32 Wi-Fi HTTP Integration Guide (Mode B: Live IoT)</CardTitle>
          <CardDescription>
            Send authenticated JSON payloads over HTTP/HTTPS from your ESP32 microcontroller to stream real DS18B20 / DHT22 / BME280 readings.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="endpoints">
            <TabsList>
              <TabsTrigger value="endpoints">API Endpoints</TabsTrigger>
              <TabsTrigger value="payload">JSON Payloads</TabsTrigger>
              <TabsTrigger value="arduino">ESP32 Arduino Sketch</TabsTrigger>
            </TabsList>

            <TabsContent value="endpoints" className="space-y-3 text-xs">
              <div className="rounded-lg bg-[#071021] border border-[#1E3356] p-3 font-mono space-y-2">
                <p>
                  <span className="text-cyan-400">POST</span> {baseOrigin}/api/esp32/telemetry
                </p>
                <p className="text-slate-400 font-sans">
                  Ingests live temperature reading, updates excursion tracking, and returns medicine thresholds + alarm commands.
                </p>
              </div>
              <div className="rounded-lg bg-[#071021] border border-[#1E3356] p-3 font-mono space-y-2">
                <p>
                  <span className="text-emerald-400">GET</span> {baseOrigin}/api/esp32/config?device_id=MTG-ESP32-001
                </p>
                <p className="text-slate-400 font-sans">
                  Retrieves currently assigned medicine thresholds (min, max, warning margin) and alarm status.
                </p>
              </div>
              <div className="rounded-lg bg-[#071021] border border-[#1E3356] p-3 font-mono space-y-2">
                <p>
                  <span className="text-cyan-400">POST</span> {baseOrigin}/api/esp32/heartbeat &nbsp;|&nbsp;{' '}
                  <span className="text-cyan-400">POST</span> {baseOrigin}/api/esp32/ack
                </p>
                <p className="text-slate-400 font-sans">
                  Header required on all ESP32 requests: <code className="text-amber-300">X-Device-Token: &lt;generated_token&gt;</code>
                </p>
              </div>
              <p className="text-slate-400">
                Local-network operation: When running on a local Wi-Fi router without internet access, point the ESP32 to{' '}
                <code className="font-mono text-cyan-300">{state?.settings.local_network_url}</code>.
              </p>
            </TabsContent>

            <TabsContent value="payload">
              <pre className="rounded-lg bg-[#071021] border border-[#1E3356] p-4 text-xs font-mono text-cyan-200 overflow-x-auto">
{`// POST /api/esp32/telemetry
// Headers: Content-Type: application/json | X-Device-Token: <YOUR_DEVICE_TOKEN>
{
  "device_id": "MTG-ESP32-001",
  "temperature": 5.4,
  "medicine": "Insulin",
  "status": "SAFE",
  "sensor_connected": true,
  "ip_address": "192.168.1.142",
  "wifi_rssi": -56,
  "timestamp": "${new Date().toISOString()}"
}`}
              </pre>
            </TabsContent>

            <TabsContent value="arduino">
              <pre className="rounded-lg bg-[#071021] border border-[#1E3356] p-4 text-xs font-mono text-slate-200 overflow-x-auto">
{`#include <WiFi.h>
#include <HTTPClient.h>

const char* SERVER_URL = "${baseOrigin}/api/esp32/telemetry";
const char* DEVICE_TOKEN = "<PASTE_TOKEN_FROM_ROTATE_TOKEN>";

void sendReading(float tempC, bool sensorOk) {
  HTTPClient http;
  http.begin(SERVER_URL);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Token", DEVICE_TOKEN);

  String payload = "{\\"device_id\\":\\"MTG-ESP32-001\\",\\"temperature\\":" +
                   String(tempC, 2) + ",\\"sensor_connected\\":" +
                   String(sensorOk ? "true" : "false") + "}";

  int code = http.POST(payload);
  if (code == 200) {
    String resp = http.getString();
    // Parse resp["alarm"]["buzzer"], ["red_led"], ["green_led"] to drive GPIO pins
  }
  http.end();
}`}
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
              <div className="rounded-lg bg-[#071021] border border-amber-500/40 p-3 font-mono text-xs text-amber-300 break-all">
                {issuedToken.token}
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => handleCopy(issuedToken.token)}>
                  {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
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
              <label className="text-xs text-slate-300 block mb-1">Device Name</label>
              <Input value={editName} onChange={(e) => setEditName(e.target.value)} required />
            </div>
            <div>
              <label className="text-xs text-slate-300 block mb-1">Firmware Version</label>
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
