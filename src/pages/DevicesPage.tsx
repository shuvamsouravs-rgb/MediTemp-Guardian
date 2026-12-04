import React, { useState } from 'react';
import { toast } from 'sonner';
import {
  Bell,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  ExternalLink,
  KeyRound,
  Monitor,
  Navigation,
  Power,
  RefreshCw,
  Settings2,
  Terminal,
  Thermometer,
  Usb,
  VolumeX,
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
  const {
    state,
    currentUser,
    activeDevice,
    isEsp32Connected,
    esp32Transport,
    esp32ConnectedDevice,
    isInIframe,
    usbSerialSupported,
    usbSerialBlocked,
    usbSerialConnected,
    usbSerialConnecting,
    usbSerialPortLabel,
    usbSerialLogs,
    connectEsp32Usb,
    disconnectEsp32Usb,
    sendDeviceCommand,
    rotateDeviceToken,
    updateDevice,
  } = useMediTemp();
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

  const arduinoSketch = `/*
 * MediTemp Guardian — ESP32 Real Hardware Firmware (Mode B: Live IoT)
 * Board: ESP32 Dev Module (ESP32-WROOM-32, CP2102, 115200 baud)
 *
 * Tested Hardware Connections (DO NOT CHANGE):
 *   - DS18B20 DATA  -> GPIO4  (with 4.7k ohm pull-up to 3.3V)
 *   - DS18B20 VCC   -> 3.3V   | GND -> GND
 *   - Active-Low Buzzer I/O -> GPIO5 (LOW = ON, HIGH = OFF)
 *   - Buzzer VCC    -> 3.3V   | GND -> Common GND
 *
 * Optional Hardware Modules (set to 1 only when physically connected):
 */
#define ENABLE_GPS           0   // 1 = NEO-6M UART2 (RX=16, TX=17, requires TinyGPSPlus)
#define ENABLE_OLED          0   // 1 = SSD1306 I2C 0x3C (requires Adafruit_GFX & Adafruit_SSD1306)
#define ENABLE_CABIN_ACK_BTN 0   // 1 = Physical cabin ack push-button on GPIO14 (INPUT_PULLUP)
#define ENABLE_STATUS_LEDS   0   // 1 = External Red (GPIO26) & Green (GPIO27) LEDs

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <ArduinoJson.h>   // Install ArduinoJson v7.x from Arduino Library Manager
#include <time.h>
#include "secrets.h"       // Store WIFI_SSID, WIFI_PASSWORD, DEVICE_TOKEN, BASE_URL in secrets.h

/* Example secrets.h (create a second tab named secrets.h in Arduino IDE):
 * #pragma once
 * const char* WIFI_SSID     = "YOUR_2_4GHZ_HOTSPOT_SSID";
 * const char* WIFI_PASSWORD = "YOUR_HOTSPOT_PASSWORD";
 * const char* DEVICE_TOKEN  = "YOUR_ACTIVATED_MTG_ESP32_001_TOKEN";
 * // Use your public Cloud Run HTTPS URL OR local PC hotspot URL (http://10.x.x.x:3000)
 * // Do NOT use the ai.studio wrapper URL or cookie-gated preview URL.
 * const char* BASE_URL      = "${baseOrigin}";
 */

// Exact Tested GPIO Assignments
#define ONE_WIRE_BUS 4
#define BUZZER_PIN   5
#define BUZZER_ON    LOW   // Active-low buzzer module: LOW = ON
#define BUZZER_OFF   HIGH  // Active-low buzzer module: HIGH = OFF

#if ENABLE_CABIN_ACK_BTN
#define ACK_BTN_PIN  14
#endif
#if ENABLE_STATUS_LEDS
#define RED_LED_PIN   26
#define GREEN_LED_PIN 27
#endif

const char* DEVICE_ID        = "MTG-ESP32-001";
const char* FIRMWARE_VERSION = "v2.4.0-ESP32-GPS";

// Google Trust Services Root R4 (valid 2016-2036, verifies *.run.app / Cloud Run TLS)
const char* GTS_ROOT_R4_CA = R"EOF(
-----BEGIN CERTIFICATE-----
MIICCTCCAY6gAwIBAgINAgPlwGjvYxqccpBQUjAKBggqhkjOPQQDAzBHMQswCQYD
VQQGEwJVUzEiMCAGA1UEChMZR29vZ2xlIFRydXN0IFNlcnZpY2VzIExMQzEUMBIG
A1UEAxMLR1RTIFJvb3QgUjQwHhcNMTYwNjIyMDAwMDAwWhcNMzYwNjIyMDAwMDAw
WjBHMQswCQYDVQQGEwJVUzEiMCAGA1UEChMZR29vZ2xlIFRydXN0IFNlcnZpY2Vz
IExMQzEUMBIGA1UEAxMLR1RTIFJvb3QgUjQwdjAQBgcqhkjOPQIBBgUrgQQAIgNi
AATzdHOnaItgrkO4NcWBMHtLSZ37wWHO5t5GvWvVYRg1rkDdc/eJkTBa6zzuhXyi
QHY7qca4R9gq55KRanPpsXI5nymfopjTX15YhmUPoYRlBtHci8nHc8iMai/lxKv
RHYqjQjBAMA4GA1UdDwEB/wQEAwIBhjAPBgNVHRMBAf8EBTADAQH/MB0GA1UdDgQW
BBSATNbrdP9JNqPV2Py1PsVq8JQdjDAKBggqhkjOPQQDAwNpADBmAjEA6ED/g94D
9J+uHXqnLrmvT/aDHQ4thQEd0dlq7A/Cr8deVl5c1RxYIigL9zC2L7F8AjEA8GE8
p/SgguMh1YQdc4acLa/KNJvxn7kjNuK8YAOdgLOaVsjh4rsUecrNIdSUtUlD
-----END CERTIFICATE-----
)EOF";

OneWire oneWire(ONE_WIRE_BUS);
DallasTemperature sensors(&oneWire);

#if ENABLE_OLED
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
Adafruit_SSD1306 oled(128, 64, &Wire, -1);
#endif

#if ENABLE_GPS
#include <TinyGPSPlus.h>
TinyGPSPlus gps;
HardwareSerial gpsSerial(2);
#endif

// Dynamic backend-synced configuration (defaults until /api/esp32/config responds)
String activeShipmentId = "";
String activeMedicineId = "";
float safeMinC    = 2.0f;
float safeMaxC    = 8.0f;
float warnMarginC = 0.5f;

// Non-blocking alarm & scheduling timers
bool alarmActive       = false;
bool alarmAcknowledged = false;
bool buzzerPinStateOn  = false;
unsigned long alarmRepeatMs   = 20000UL; // Synced from server (20,000 - 120,000 ms)
unsigned long lastAlarmBeepMs = 0;
unsigned long beepPulseEndMs  = 0;
unsigned long testBeepEndMs   = 0;
unsigned long lastTelemetryMs = 0;
unsigned long lastConfigMs    = 0;
unsigned long lastWifiRetryMs = 0;
String serialCmdBuffer = "";

const unsigned long TELEMETRY_INTERVAL_MS   = 5000UL;  // Safely within 20s watchdog
const unsigned long CONFIG_INTERVAL_MS      = 60000UL; // Re-sync thresholds every 60s
const unsigned long WIFI_RETRY_INTERVAL_MS  = 10000UL;
const unsigned long ALARM_BEEP_DURATION_MS  = 700UL;

// Circular RAM buffer for offline hill/weak-Wi-Fi blind spots
struct BufferedReading {
  float tempC;
  bool sensorConnected;
  unsigned long capturedMs;
  String isoTime;
};
const int MAX_OFFLINE_BUFFER = 40;
BufferedReading offlineRing[MAX_OFFLINE_BUFFER];
int offlineHead  = 0;
int offlineCount = 0;

void setBuzzer(bool turnOn) {
  if (buzzerPinStateOn == turnOn) return;
  buzzerPinStateOn = turnOn;
  digitalWrite(BUZZER_PIN, turnOn ? BUZZER_ON : BUZZER_OFF);
}

void handleIncomingCommand(String cmd) {
  cmd.trim();
  if (cmd.startsWith("CMD:")) cmd = cmd.substring(4);
  if (cmd.length() == 0) return;
  Serial.printf("[CMD] Executed: %s\\n", cmd.c_str());
  if (cmd == "SILENCE_BUZZER") {
    alarmAcknowledged = true;
    testBeepEndMs = 0;
    beepPulseEndMs = 0;
    setBuzzer(false);
  } else if (cmd == "TEST_BUZZER") {
    testBeepEndMs = millis() + 800UL;
  } else if (cmd == "BUZZ_REPEAT" && !alarmAcknowledged) {
    lastAlarmBeepMs = 0;
  } else if (cmd == "REFRESH") {
    lastConfigMs = 0;
  }
}

void processSerialCommands() {
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\\n' || c == '\\r') {
      if (serialCmdBuffer.length() > 0) {
        handleIncomingCommand(serialCmdBuffer);
        serialCmdBuffer = "";
      }
    } else if (serialCmdBuffer.length() < 96) {
      serialCmdBuffer += c;
    }
  }
}

bool getUtcIsoTime(String& outIso) {
  struct tm timeinfo;
  if (!getLocalTime(&timeinfo, 10) || timeinfo.tm_year < (2024 - 1900)) {
    return false;
  }
  char buf[28];
  strftime(buf, sizeof(buf), "%Y-%m-%dT%H:%M:%SZ", &timeinfo);
  outIso = String(buf);
  return true;
}

void queueOfflineReading(float tempC, bool sensorOk) {
  String iso;
  bool hasIso = getUtcIsoTime(iso);
  int idx = (offlineHead + offlineCount) % MAX_OFFLINE_BUFFER;
  if (offlineCount == MAX_OFFLINE_BUFFER) {
    offlineHead = (offlineHead + 1) % MAX_OFFLINE_BUFFER;
  } else {
    offlineCount++;
  }
  offlineRing[idx] = { tempC, sensorOk, millis(), hasIso ? iso : "" };
  Serial.printf("[BUFFER] Queued offline reading (%d/%d)\\n", offlineCount, MAX_OFFLINE_BUFFER);
}

bool beginHttpRequest(HTTPClient& http, WiFiClient& plainClient, WiFiClientSecure& secureClient, const String& path) {
  String url = String(BASE_URL) + path;
  http.setTimeout(8000);
  if (url.startsWith("https://")) {
    secureClient.setCACert(GTS_ROOT_R4_CA);
    return http.begin(secureClient, url);
  }
  return http.begin(plainClient, url);
}

void connectWiFiInitial() {
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.printf("[WIFI] Connecting to %s", WIFI_SSID);
  unsigned long start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < 15000UL) {
    delay(400);
    Serial.print(".");
  }
  Serial.println();
  if (WiFi.status() == WL_CONNECTED) {
    Serial.print("[WIFI] Connected! IP: ");
    Serial.print(WiFi.localIP());
    Serial.printf(" | RSSI: %d dBm\\n", WiFi.RSSI());
  } else {
    Serial.println("[WIFI] Offline at boot; local monitoring & buffering active.");
  }
}

void fetchDeviceConfig() {
  if (WiFi.status() != WL_CONNECTED) return;
  WiFiClient plainClient;
  WiFiClientSecure secureClient;
  HTTPClient http;
  String path = String("/api/esp32/config?device_id=") + DEVICE_ID;
  if (!beginHttpRequest(http, plainClient, secureClient, path)) return;

  http.addHeader("X-Device-Token", DEVICE_TOKEN);
  int code = http.GET();
  if (code == 200) {
    JsonDocument doc;
    DeserializationError err = deserializeJson(doc, http.getString());
    if (!err && doc["ok"] == true) {
      if (!doc["shipment_id"].isNull()) activeShipmentId = doc["shipment_id"].as<String>();
      if (!doc["medicine"].isNull()) {
        activeMedicineId = doc["medicine"]["id"].as<String>();
        safeMinC    = doc["medicine"]["min_temperature"] | safeMinC;
        safeMaxC    = doc["medicine"]["max_temperature"] | safeMaxC;
        warnMarginC = doc["medicine"]["warning_margin"]  | warnMarginC;
      }
      unsigned long repeatSec = doc["alarm_repeat_interval_seconds"] | 20UL;
      repeatSec = constrain(repeatSec, 20UL, 120UL);
      alarmRepeatMs = repeatSec * 1000UL;
      if (!doc["alarm"].isNull()) {
        alarmActive       = doc["alarm"]["active"]       | alarmActive;
        alarmAcknowledged = doc["alarm"]["acknowledged"] | alarmAcknowledged;
        if (alarmAcknowledged || !alarmActive) setBuzzer(false);
      }
      Serial.printf("[CONFIG] Synced shipment=%s safe=%.1f..%.1fC repeat=%lus\\n",
        activeShipmentId.c_str(), safeMinC, safeMaxC, repeatSec);
    }
  } else {
    Serial.printf("[CONFIG] HTTP %d (%s)\\n", code, http.errorToString(code).c_str());
  }
  http.end();
}

void flushOfflineBatch() {
  if (offlineCount == 0 || WiFi.status() != WL_CONNECTED) return;

  JsonDocument doc;
  doc["device_id"] = DEVICE_ID;
  if (activeShipmentId.length() > 0) doc["shipment_id"] = activeShipmentId;
  JsonArray arr = doc["readings"].to<JsonArray>();

  unsigned long nowMs = millis();
  for (int i = 0; i < offlineCount; i++) {
    int idx = (offlineHead + i) % MAX_OFFLINE_BUFFER;
    JsonObject item = arr.add<JsonObject>();
    item["sensor_connected"] = offlineRing[idx].sensorConnected;
    item["gps_connected"]    = (ENABLE_GPS == 1);
    if (offlineRing[idx].sensorConnected) {
      item["temperature"] = serialized(String(offlineRing[idx].tempC, 2));
    } else {
      item["temperature"] = nullptr;
    }
    if (offlineRing[idx].isoTime.length() > 0) {
      item["recorded_at"] = offlineRing[idx].isoTime;
    } else {
      item["age_seconds"] = (nowMs - offlineRing[idx].capturedMs) / 1000UL;
    }
  }

  String body;
  serializeJson(doc, body);

  WiFiClient plainClient;
  WiFiClientSecure secureClient;
  HTTPClient http;
  if (!beginHttpRequest(http, plainClient, secureClient, "/api/esp32/sync-batch")) return;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Token", DEVICE_TOKEN);
  int code = http.POST(body);
  if (code == 200) {
    Serial.printf("[SYNC] Flushed %d buffered readings.\\n", offlineCount);
    offlineHead  = 0;
    offlineCount = 0;
  } else {
    Serial.printf("[SYNC] Batch sync failed: HTTP %d\\n", code);
  }
  http.end();
}

void updateBuzzer(unsigned long nowMs) {
  if (testBeepEndMs > 0) {
    if ((long)(testBeepEndMs - nowMs) > 0) {
      setBuzzer(true);
      return;
    }
    testBeepEndMs = 0;
  }

  if (!alarmActive || alarmAcknowledged) {
    beepPulseEndMs = 0;
    setBuzzer(false);
    return;
  }

  if (lastAlarmBeepMs == 0 || (nowMs - lastAlarmBeepMs >= alarmRepeatMs)) {
    lastAlarmBeepMs = nowMs;
    beepPulseEndMs  = nowMs + ALARM_BEEP_DURATION_MS;
    Serial.println("[ALARM] Active-low buzzer ON (GPIO5 = LOW)");
  }

  setBuzzer((long)(beepPulseEndMs - nowMs) > 0);
}

void sendTelemetry(float tempC, bool probeOk) {
  JsonDocument doc;
  doc["device_id"]        = DEVICE_ID;
  doc["sensor_connected"] = probeOk;
  doc["gps_connected"]    = (ENABLE_GPS == 1);
  doc["firmware_version"] = FIRMWARE_VERSION;
  doc["wifi_status"]      = "Wi-Fi Connected (ESP32)";
  doc["network_status"]   = "WIFI_OK";
  doc["ip_address"]       = WiFi.localIP().toString();
  doc["wifi_rssi"]        = WiFi.RSSI();
  doc["oled_status"]      = (ENABLE_OLED == 1) ? "SSD1306 ACTIVE" : "Headless Node (Serial + Cloud)";
  if (activeShipmentId.length() > 0) doc["shipment_id"] = activeShipmentId;
  if (activeMedicineId.length() > 0) doc["medicine_id"] = activeMedicineId;

  if (probeOk) {
    doc["temperature"] = serialized(String(tempC, 2));
  } else {
    doc["temperature"] = nullptr;
  }

#if ENABLE_GPS
  JsonObject gpsObj = doc["gps"].to<JsonObject>();
  gpsObj["latitude"]  = serialized(String(gps.location.lat(), 6));
  gpsObj["longitude"] = serialized(String(gps.location.lng(), 6));
  gpsObj["speed_kmh"] = serialized(String(gps.speed.kmph(), 1));
  gpsObj["gps_fix"]   = gps.location.isValid();
#endif

  String iso;
  if (getUtcIsoTime(iso)) {
    doc["timestamp"] = iso;
  }

  String body;
  serializeJson(doc, body);

  WiFiClient plainClient;
  WiFiClientSecure secureClient;
  HTTPClient http;
  if (!beginHttpRequest(http, plainClient, secureClient, "/api/esp32/telemetry")) {
    queueOfflineReading(tempC, probeOk);
    return;
  }
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Token", DEVICE_TOKEN);
  int code = http.POST(body);

  if (code == 200) {
    JsonDocument resp;
    if (!deserializeJson(resp, http.getString())) {
      if (!resp["thresholds"].isNull()) {
        safeMinC    = resp["thresholds"]["min_temperature"] | safeMinC;
        safeMaxC    = resp["thresholds"]["max_temperature"] | safeMaxC;
        warnMarginC = resp["thresholds"]["warning_margin"]  | warnMarginC;
      }
      if (!resp["alarm"].isNull()) {
        alarmActive       = resp["alarm"]["active"]       | alarmActive;
        alarmAcknowledged = resp["alarm"]["acknowledged"] | alarmAcknowledged;
        unsigned long repeatSec = resp["alarm"]["repeat_interval_seconds"] | (alarmRepeatMs / 1000UL);
        alarmRepeatMs = constrain(repeatSec, 20UL, 120UL) * 1000UL;
      }
      for (JsonVariant cmdVar : resp["pending_commands"].as<JsonArray>()) {
        handleIncomingCommand(cmdVar.as<String>());
      }
      Serial.printf("[TELEMETRY] OK | Temp=%s | Status=%s | Buzzer=%s | Ack=%s\\n",
        probeOk ? (String(tempC, 2) + "C").c_str() : "ERR", resp["evaluated_status"] | "?", alarmActive ? "ON" : "OFF", alarmAcknowledged ? "YES" : "NO");
    }
  } else {
    Serial.printf("[TELEMETRY] Failed HTTP %d (%s)\\n", code, http.errorToString(code).c_str());
    queueOfflineReading(tempC, probeOk);
  }
  http.end();
}

void setup() {
  // Pre-set GPIO5 HIGH before OUTPUT so active-low buzzer stays silent at boot
  digitalWrite(BUZZER_PIN, BUZZER_OFF);
  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, BUZZER_OFF);

#if ENABLE_STATUS_LEDS
  pinMode(RED_LED_PIN, OUTPUT);
  pinMode(GREEN_LED_PIN, OUTPUT);
#endif
#if ENABLE_CABIN_ACK_BTN
  pinMode(ACK_BTN_PIN, INPUT_PULLUP);
#endif

  Serial.begin(115200);
  delay(200);
  Serial.println("\\n=== MediTemp Guardian ESP32 Node Booting ===");

  sensors.begin();
  sensors.setResolution(12);
  Serial.printf("[SENSOR] DS18B20 probes found on GPIO4: %d\\n", sensors.getDeviceCount());

#if ENABLE_GPS
  gpsSerial.begin(9600, SERIAL_8N1, 16, 17);
#endif
#if ENABLE_OLED
  oled.begin(SSD1306_SWITCHCAPVCC, 0x3C);
#endif

  connectWiFiInitial();
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");
  fetchDeviceConfig();
  lastConfigMs = millis();
}

void loop() {
#if ENABLE_GPS
  while (gpsSerial.available() > 0) gps.encode(gpsSerial.read());
#endif

  processSerialCommands();
  unsigned long nowMs = millis();

  // Auto-reconnect Wi-Fi if dropped
  if (WiFi.status() != WL_CONNECTED && (nowMs - lastWifiRetryMs >= WIFI_RETRY_INTERVAL_MS)) {
    lastWifiRetryMs = nowMs;
    Serial.println("[WIFI] Reconnecting...");
    WiFi.reconnect();
  }

  // Non-blocking active-low buzzer & optional cabin button
  updateBuzzer(nowMs);

#if ENABLE_CABIN_ACK_BTN
  if (digitalRead(ACK_BTN_PIN) == LOW && alarmActive && !alarmAcknowledged) {
    alarmAcknowledged = true;
    setBuzzer(false);
    if (WiFi.status() == WL_CONNECTED) {
      WiFiClient plainClient;
      WiFiClientSecure secureClient;
      HTTPClient http;
      if (beginHttpRequest(http, plainClient, secureClient, "/api/esp32/ack")) {
        http.addHeader("Content-Type", "application/json");
        http.addHeader("X-Device-Token", DEVICE_TOKEN);
        http.POST(String("{\\"device_id\\":\\"") + DEVICE_ID + "\\",\\"acknowledged_by\\":\\"Cabin Ack Button\\"}");
        http.end();
      }
    }
  }
#endif

  if (lastConfigMs == 0 || (nowMs - lastConfigMs >= CONFIG_INTERVAL_MS)) {
    lastConfigMs = nowMs;
    fetchDeviceConfig();
  }

  if (lastTelemetryMs == 0 || (nowMs - lastTelemetryMs >= TELEMETRY_INTERVAL_MS)) {
    lastTelemetryMs = nowMs;
    sensors.requestTemperatures();
    float tempC = sensors.getTempCByIndex(0);
    bool probeOk = (tempC != DEVICE_DISCONNECTED_C && tempC > -55.0f && tempC < 125.0f);

    // Local threshold fallback so alarm works even offline
    bool localCrit = probeOk && (tempC < safeMinC || tempC > safeMaxC);
    if (!localCrit) {
      alarmActive = false;
      alarmAcknowledged = false;
    } else if (WiFi.status() != WL_CONNECTED) {
      alarmActive = true;
    }

#if ENABLE_STATUS_LEDS
    digitalWrite(RED_LED_PIN, (!probeOk || localCrit) ? HIGH : LOW);
    digitalWrite(GREEN_LED_PIN, (probeOk && !localCrit) ? HIGH : LOW);
#endif

    // Dual-transport USB Web Serial bridge frame (115200 baud)
    Serial.printf(
      "MTG_SERIAL:{\\"device_id\\":\\"%s\\",\\"temperature\\":%s,\\"sensor_connected\\":%s,\\"buzzer_active\\":%s,\\"firmware_version\\":\\"%s\\"}\\n",
      DEVICE_ID,
      probeOk ? String(tempC, 2).c_str() : "null",
      probeOk ? "true" : "false",
      buzzerPinStateOn ? "true" : "false",
      FIRMWARE_VERSION
    );

    if (WiFi.status() == WL_CONNECTED) {
      flushOfflineBatch();
      sendTelemetry(tempC, probeOk);
    } else {
      Serial.printf("[OFFLINE] Temp=%s probe=%s\\n", probeOk ? (String(tempC, 2) + "C").c_str() : "ERR", probeOk ? "OK" : "ERR");
      queueOfflineReading(tempC, probeOk);
    }
  }
}`;

  const primaryDeviceId = esp32ConnectedDevice?.id ?? activeDevice?.id ?? 'MTG-ESP32-001';

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold font-display text-[var(--mt-text)]">
          ESP32 + OLED + NEO-6M GPS Device Management &amp; IoT API
        </h2>
        <p className="text-sm text-[var(--mt-text-muted)]">
          Operate your physical ESP32 DevKit over direct USB Serial (COM3, 115200 baud) or Wi-Fi HTTP Mode B, control the GPIO5 buzzer, and configure thresholds.
        </p>
      </div>

      {/* ESP32 DevKit Live Connection & USB Serial Panel */}
      <Card
        className={
          isEsp32Connected
            ? 'border-emerald-500/55 bg-emerald-50/70 dark:bg-emerald-950/25'
            : 'border-[var(--mt-border)]'
        }
      >
        <CardContent className="pt-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div
                className={`h-11 w-11 rounded-xl flex items-center justify-center shrink-0 border ${
                  isEsp32Connected
                    ? 'bg-emerald-500/20 border-emerald-500/45 text-emerald-600 dark:text-emerald-400'
                    : 'bg-[var(--mt-surface-alt)] border-[var(--mt-border)] text-[var(--mt-text-subtle)]'
                }`}
              >
                {isEsp32Connected ? <CheckCircle2 className="h-6 w-6" /> : <Cpu className="h-6 w-6" />}
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${
                      isEsp32Connected ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                    }`}
                  />
                  <h3 className="text-base font-bold font-display text-[var(--mt-text)]">
                    {isEsp32Connected ? 'ESP32 DevKit is connected' : 'ESP32 DevKit is not connected'}
                  </h3>
                  {isEsp32Connected && (
                    <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      ({esp32Transport === 'USB_SERIAL' ? 'USB Web Serial · 115200 baud' : 'Wi-Fi HTTP Mode B'})
                    </span>
                  )}
                </div>
                <p className="text-xs text-[var(--mt-text-muted)]">
                  {isEsp32Connected ? (
                    <>
                      Active Hardware: <span className="font-mono font-semibold text-[var(--mt-text)]">{primaryDeviceId}</span>
                      {usbSerialPortLabel ? ` · ${usbSerialPortLabel}` : ''} · DS18B20 (GPIO4):{' '}
                      <span className="font-mono font-bold text-[var(--mt-text)]">
                        {esp32ConnectedDevice?.sensor_connected && esp32ConnectedDevice.current_temperature !== null
                          ? `${esp32ConnectedDevice.current_temperature.toFixed(2)} °C`
                          : 'Waiting probe reading'}
                      </span>{' '}
                      · Buzzer (GPIO5 active-low):{' '}
                      <span className="font-mono font-semibold text-[var(--mt-text)]">
                        {esp32ConnectedDevice?.buzzer_active ? 'ON (LOW)' : 'OFF (HIGH)'}
                      </span>
                    </>
                  ) : (
                    'Plug your ESP32-WROOM-32 DevKit into USB (CP2102, 115200 baud) and click Connect ESP32 DevKit (USB), or power it on Wi-Fi Mode B.'
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {usbSerialSupported ? (
                usbSerialConnected ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void disconnectEsp32Usb()}
                  >
                    <Power className="h-3.5 w-3.5 text-red-500" />
                    Disconnect USB
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="success"
                    disabled={usbSerialConnecting}
                    onClick={() => void connectEsp32Usb(primaryDeviceId)}
                  >
                    <Usb className="h-3.5 w-3.5" />
                    {usbSerialConnecting ? 'Connecting...' : 'Connect ESP32 DevKit (USB)'}
                  </Button>
                )
              ) : (
                <span className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                  Web Serial requires Chrome/Edge on desktop.
                </span>
              )}

              {(isInIframe || usbSerialBlocked || !usbSerialSupported) && !usbSerialConnected && (
                <a
                  href={typeof window !== 'undefined' ? window.location.href : '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-500/45 bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 text-xs font-semibold transition-colors"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open in New Tab (USB)
                </a>
              )}

              <Button
                size="sm"
                variant="secondary"
                onClick={async () => {
                  if (await sendDeviceCommand(primaryDeviceId, 'TEST_BUZZER')) {
                    toast.info(`Test Buzzer (GPIO5 LOW) sent to ${primaryDeviceId}`);
                  }
                }}
              >
                <Bell className="h-3.5 w-3.5" />
                Test Buzzer (GPIO5)
              </Button>

              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  if (await sendDeviceCommand(primaryDeviceId, 'SILENCE_BUZZER')) {
                    toast.success(`Silence Buzzer (GPIO5 HIGH) sent to ${primaryDeviceId}`);
                  }
                }}
              >
                <VolumeX className="h-3.5 w-3.5" />
                Silence Buzzer
              </Button>
            </div>
          </div>

          {!isEsp32Connected && (
            <div className="rounded-lg border border-[var(--mt-border)] bg-[var(--mt-surface-alt)] px-3.5 py-2.5 text-[11px] text-[var(--mt-text-muted)] flex flex-wrap items-center gap-x-5 gap-y-1">
              <span>
                <strong className="text-[var(--mt-text)]">1. USB COM3:</strong> Close Arduino IDE Serial Monitor first, then click{' '}
                <strong className="text-[var(--mt-text)]">Connect ESP32 DevKit (USB)</strong>.
              </span>
              {(isInIframe || usbSerialBlocked) && (
                <span className="text-amber-700 dark:text-amber-300">
                  <strong>2. Embedded Preview:</strong> Browser blocks USB inside iframes — click{' '}
                  <strong>Open in New Tab (USB)</strong> above.
                </span>
              )}
              <span>
                <strong className="text-[var(--mt-text)]">Wi-Fi Mode B:</strong> Generate a device token below and paste it into{' '}
                <code className="font-mono text-[var(--mt-accent-text)]">secrets.h</code>.
              </span>
            </div>
          )}

          {(usbSerialConnected || usbSerialLogs.length > 0) && (
            <div className="rounded-lg border border-[var(--mt-border)] bg-[var(--mt-surface-solid)] p-3 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono text-[var(--mt-text-muted)]">
                <span className="flex items-center gap-1.5 font-semibold text-[var(--mt-text)]">
                  <Terminal className="h-3.5 w-3.5 text-[var(--mt-accent-text)]" />
                  ESP32 USB Serial Monitor (115200 baud)
                </span>
                <span>{usbSerialConnected ? 'Streaming Live' : 'Disconnected'}</span>
              </div>
              <pre className="max-h-36 overflow-y-auto text-[11px] font-mono text-[var(--mt-text-muted)] leading-relaxed whitespace-pre-wrap">
                {usbSerialLogs.length > 0 ? usbSerialLogs.slice(-15).join('\n') : 'Waiting for serial frames from ESP32...'}
              </pre>
            </div>
          )}
        </CardContent>
      </Card>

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
                      <span className={statusColor}>
                        {isEsp32Connected && esp32ConnectedDevice?.id === dev.id
                          ? 'ESP32 DevKit is connected'
                          : dev.connection_status.replaceAll('_', ' ')}
                      </span>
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
                  {(dev.connection_status === 'OFFLINE' ||
                    (state?.settings.operation_mode === 'LIVE_IOT' &&
                      (!usbSerialConnected || esp32ConnectedDevice?.id !== dev.id))) && (
                    <Button
                      size="sm"
                      variant="success"
                      disabled={usbSerialConnecting}
                      onClick={async () => {
                        if (state?.settings.operation_mode === 'LIVE_IOT') {
                          await connectEsp32Usb(dev.id);
                        } else if (await sendDeviceCommand(dev.id, 'CONNECT')) {
                          toast.success(`Connect command sent to ${dev.id}`);
                        }
                      }}
                    >
                      <Power className="h-3.5 w-3.5" />
                      {state?.settings.operation_mode === 'LIVE_IOT' ? 'Connect ESP32 (USB)' : 'Connect Device'}
                    </Button>
                  )}

                  {dev.connection_status !== 'OFFLINE' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        if (usbSerialConnected && esp32ConnectedDevice?.id === dev.id) {
                          await disconnectEsp32Usb();
                          toast.info(`${dev.id} USB Serial disconnected`);
                        } else if (await sendDeviceCommand(dev.id, 'DISCONNECT')) {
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
              <TabsTrigger value="arduino">ESP32 Sketch (GPIO4 + GPIO5 Active-Low)</TabsTrigger>
            </TabsList>

            <TabsContent value="endpoints" className="space-y-3 text-xs">
              <div className="rounded-xl dark:rounded-lg bg-[#EAF4FF]/65 dark:bg-[var(--mt-surface-alt)] border border-[#BBD9FF] dark:border-[var(--mt-border)] p-3 font-mono space-y-2">
                <p>
                  <span className="text-[#4169E1] dark:text-[var(--mt-accent-text)] font-bold">POST</span> {baseOrigin}/api/esp32/telemetry
                </p>
                <p className="text-[var(--mt-text-muted)] font-sans">
                  Ingests DS18B20 temperature (plus optional GPS &amp; OLED status), updates excursion tracking, and returns active medicine limits, buzzer state, and queued commands.
                </p>
              </div>
              <div className="rounded-xl dark:rounded-lg bg-[#FEECEC]/70 dark:bg-[var(--mt-surface-alt)] border border-[#F8B8BA] dark:border-[var(--mt-border)] p-3 font-mono space-y-2">
                <p>
                  <span className="text-[#E5484D] dark:text-red-400 font-bold">POST</span> {baseOrigin}/api/esp32/alert
                </p>
                <p className="text-[var(--mt-text-muted)] font-sans">
                  Immediate threshold breach or probe failure report from edge firmware.
                </p>
              </div>
              <div className="rounded-xl dark:rounded-lg bg-[#F0EBFF]/70 dark:bg-[var(--mt-surface-alt)] border border-[#D3C4FF] dark:border-[var(--mt-border)] p-3 font-mono space-y-2">
                <p>
                  <span className="text-[#6D28D9] dark:text-[var(--mt-accent-text)] font-bold">POST</span> {baseOrigin}/api/esp32/sync-batch
                </p>
                <p className="text-[var(--mt-text-muted)] font-sans">
                  Uploads buffered readings and local driver acknowledgments recorded during weak-network blind spots.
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
                Hardware BASE_URL note: Point ESP32 firmware to your public Cloud Run service URL or local Windows hotspot server{' '}
                <code className="font-mono text-[var(--mt-accent-text)]">{state?.settings.local_network_url}</code> (not the cookie-protected AI Studio wrapper URL).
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
  "medicine_id": "med-insulin-demo",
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
