import { GoogleGenAI, Type } from '@google/genai';
import {
  MedicineProfile,
  PassportAiSummary,
  PassportEvidenceSnapshot,
  PassportJourneyEvent,
  ShipmentRecord,
} from '../shared/safety.js';

const AI_MODEL_NAME = 'gemini-4-hydrogen';

export class AiServiceUnavailableError extends Error {
  public readonly statusCode: number;
  constructor(message: string, statusCode = 503) {
    super(message);
    this.name = 'AiServiceUnavailableError';
    this.statusCode = statusCode;
  }
}

export async function generatePassportAiRiskSummary(params: {
  passportId: string;
  shipment: ShipmentRecord;
  medicine: MedicineProfile | null;
  evidence: PassportEvidenceSnapshot;
  journey: PassportJourneyEvent[];
  documentsCount: number;
  actorName: string;
}): Promise<PassportAiSummary> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new AiServiceUnavailableError(
      'AI Risk Analysis requires a configured GEMINI_API_KEY in Settings > Secrets. Verified telemetry and human review remain unaffected.',
      503
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const payloadForPrompt = {
    passport_id: params.passportId,
    shipment_code: params.shipment.shipment_code,
    shipment_status: params.shipment.status,
    terrain_type: params.shipment.terrain_type ?? 'Unspecified',
    route_corridor: params.shipment.route_corridor ?? `${params.shipment.origin} -> ${params.shipment.destination}`,
    product_name: params.medicine?.medicine_name ?? 'Unspecified Product',
    product_safe_range_c: {
      min: params.evidence.product_min_temp,
      max: params.evidence.product_max_temp,
      warning_margin: params.evidence.product_warning_margin,
      freeze_sensitive: Boolean(params.medicine?.freeze_sensitivity),
      heat_sensitive: Boolean(params.medicine?.heat_sensitivity),
    },
    telemetry_evidence: {
      min_recorded_c: params.evidence.min_recorded_temp,
      max_recorded_c: params.evidence.max_recorded_temp,
      avg_recorded_c: params.evidence.avg_recorded_temp,
      total_readings: params.evidence.total_readings,
      measured_live_count: params.evidence.measured_live_count,
      simulated_count: params.evidence.simulated_count,
      manual_entry_count: params.evidence.manual_entry_count,
      missing_or_error_count: params.evidence.missing_or_error_count,
      data_completeness_percent: params.evidence.data_completeness_percent,
      data_gaps_count: params.evidence.data_gaps.length,
      anomalies: params.evidence.anomalies.slice(0, 12).map((a) => ({
        type: a.type,
        severity: a.severity,
        title: a.title,
        temperature: a.temperature,
        recorded_at: a.recorded_at,
      })),
    },
    attached_documents_count: params.documentsCount,
    recent_journey_events: params.journey.slice(-10).map((j) => ({
      event_type: j.event_type,
      title: j.title,
      timestamp: j.timestamp,
      source: j.source,
    })),
  };

  const response = await ai.models.generateContent({
    model: AI_MODEL_NAME,
    contents: `Analyze this pharmaceutical cold-chain Digital Evidence Passport telemetry and produce a structured advisory risk assessment:\n${JSON.stringify(payloadForPrompt)}`,
    config: {
      systemInstruction:
        'You are a pharmaceutical cold-chain QA risk analyst assistant. Evaluate ONLY the supplied verified telemetry, thresholds, data gaps, and journey events. Keep risk score (0-100) and prediction confidence (0-100) strictly separate: lower data completeness or simulated-only readings MUST lower prediction confidence. Never declare a medicine safe or unsafe as a confirmed fact; provide cautious, actionable QA review recommendations in concise plain language.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          predicted_risk_level: {
            type: Type.STRING,
            enum: ['LOW', 'MODERATE', 'ELEVATED', 'HIGH'],
          },
          predicted_risk_score: {
            type: Type.INTEGER,
            description: 'Estimated cold-chain excursion/quality risk from 0 (lowest) to 100 (highest).',
          },
          prediction_confidence: {
            type: Type.INTEGER,
            description: 'Model confidence in this prediction from 0 to 100 based on telemetry completeness and clarity.',
          },
          anomaly_detection_results: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          influencing_factors: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          recommendations: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: [
          'predicted_risk_level',
          'predicted_risk_score',
          'prediction_confidence',
          'anomaly_detection_results',
          'influencing_factors',
          'recommendations',
        ],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new AiServiceUnavailableError('Gemini AI model returned an empty response.', 502);
  }

  let parsed: {
    predicted_risk_level?: string;
    predicted_risk_score?: number;
    prediction_confidence?: number;
    anomaly_detection_results?: string[];
    influencing_factors?: string[];
    recommendations?: string[];
  };
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new AiServiceUnavailableError('Gemini AI response could not be parsed as valid JSON.', 502);
  }

  const allowedLevels = ['LOW', 'MODERATE', 'ELEVATED', 'HIGH'] as const;
  const riskLevel = allowedLevels.includes(parsed.predicted_risk_level as (typeof allowedLevels)[number])
    ? (parsed.predicted_risk_level as PassportAiSummary['predicted_risk_level'])
    : 'MODERATE';

  const clampPct = (n: unknown, fallback: number) => {
    const num = Number(n);
    if (!Number.isFinite(num)) return fallback;
    return Math.max(0, Math.min(100, Math.round(num)));
  };

  return {
    predicted_risk_level: riskLevel,
    predicted_risk_score: clampPct(parsed.predicted_risk_score, 50),
    prediction_confidence: clampPct(parsed.prediction_confidence, 50),
    data_completeness_percent: params.evidence.data_completeness_percent,
    anomaly_detection_results: Array.isArray(parsed.anomaly_detection_results)
      ? parsed.anomaly_detection_results.slice(0, 8).map((s) => String(s))
      : [],
    influencing_factors: Array.isArray(parsed.influencing_factors)
      ? parsed.influencing_factors.slice(0, 8).map((s) => String(s))
      : [],
    recommendations: Array.isArray(parsed.recommendations)
      ? parsed.recommendations.slice(0, 8).map((s) => String(s))
      : [],
    model_version: AI_MODEL_NAME,
    generated_at: new Date().toISOString(),
    generated_by: params.actorName,
    advisory_notice:
      'Advisory AI prediction generated from observed telemetry. Predictions are not confirmed QA facts and cannot declare biological product safety without authorized human verification.',
  };
}
