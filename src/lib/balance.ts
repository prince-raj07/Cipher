import { createClient, readImageFromProvider, type ReadImageInput } from "@/lib/ai";
import { ProviderError, type FailureKind } from "@/lib/errors";
import { saveSettings, type KeyState, type ProviderSettings, type Settings } from "@/lib/settings";
import type { InferenceClient } from "@huggingface/inference";

export type CapturePayload = {
  image: string;
  instruction: string;
  multiQuestion: Settings["multiQuestion"];
  answerFormat: Settings["answerFormat"];
};

export type KeyStatus = {
  state: "active" | "disabled" | "cooling" | "invalid";
  secondsLeft: number;
};

export function getKeyStatus(key: KeyState, now: number): KeyStatus {
  if (!key.enabled) return { state: "disabled", secondsLeft: 0 };
  if (key.invalid) return { state: "invalid", secondsLeft: 0 };
  if (key.cooldownUntil > now) {
    return { state: "cooling", secondsLeft: Math.max(1, Math.ceil((key.cooldownUntil - now) / 1000)) };
  }
  return { state: "active", secondsLeft: 0 };
}

type AttemptResult =
  | { ok: true; answer: string }
  | { ok: false; kind: FailureKind; retryAfter?: number; message?: string };

const clients = new Map<string, InferenceClient>();

function getClient(apiKey: string): InferenceClient {
  let client = clients.get(apiKey);
  if (!client) {
    client = createClient(apiKey);
    clients.set(apiKey, client);
  }
  return client;
}

function readInput(provider: ProviderSettings, payload: CapturePayload): ReadImageInput {
  return {
    model: provider.model,
    inferenceProvider: provider.inferenceProvider,
    maxOutputTokens: provider.maxOutputTokens,
    temperature: provider.temperature,
    image: payload.image,
    instruction: payload.instruction,
    multiQuestion: payload.multiQuestion,
    answerFormat: payload.answerFormat,
    signal: AbortSignal.timeout(90_000),
  };
}

async function requestAnswer(provider: ProviderSettings, key: KeyState, payload: CapturePayload): Promise<AttemptResult> {
  try {
    const answer = await readImageFromProvider(getClient(key.value), readInput(provider, payload));
    return { ok: true, answer };
  } catch (error) {
    if (error instanceof ProviderError) {
      return { ok: false, kind: error.kind, retryAfter: error.retryAfter, message: error.message };
    }
    return { ok: false, kind: "network" };
  }
}

function keyRef(provider: ProviderSettings, key: KeyState): string {
  return `${provider.id}:${key.id}`;
}

function pickKey(provider: ProviderSettings, attempted: Set<string>, now: number): { key: KeyState; index: number } | null {
  const total = provider.keys.length;
  if (total === 0) return null;
  for (let step = 0; step < total; step += 1) {
    const index = (((provider.rotation + step) % total) + total) % total;
    const key = provider.keys[index];
    if (attempted.has(keyRef(provider, key))) continue;
    if (!key.enabled || key.invalid || key.cooldownUntil > now) continue;
    return { key, index };
  }
  return null;
}

function errorLine(result: AttemptResult): string {
  if (result.ok) return "";
  if (result.message) return result.message;
  if (result.kind === "quota") return "API credits or quota exceeded.";
  if (result.kind === "rate_limit") return "Rate limit exceeded. Try again shortly.";
  if (result.kind === "bad_request") return "Model unavailable or does not support images.";
  if (result.kind === "network") return "Network unavailable.";
  if (result.kind === "timeout") return "Provider timed out.";
  if (result.kind === "auth") return "Authentication failed.";
  return "Provider request failed.";
}

export async function captureWithFailover(
  settings: Settings,
  payload: CapturePayload
): Promise<{ answer: string } | { error: string }> {
  const state = structuredClone(settings);
  const attempted = new Set<string>();
  const now = Date.now();
  let lastFailure: AttemptResult | null = null;
  let attemptedAny = false;

  for (const provider of state.providers) {
    for (const key of provider.keys) {
      if (key.cooldownUntil > 0 && key.cooldownUntil <= now) key.cooldownUntil = 0;
    }
  }

  for (const provider of state.providers) {
    if (!provider.enabled) continue;
    while (true) {
      const picked = pickKey(provider, attempted, Date.now());
      if (!picked) break;
      const { key, index } = picked;
      attempted.add(keyRef(provider, key));
      attemptedAny = true;
      provider.rotation = (index + 1) % provider.keys.length;

      const result = await requestAnswer(provider, key, payload);
      if (result.ok) {
        key.usageCount += 1;
        key.failures = 0;
        saveSettings(state);
        return { answer: result.answer };
      }
      lastFailure = result;
      if (result.kind === "network" || result.kind === "bad_request") {
        saveSettings(state);
        return { error: errorLine(result) };
      }
      if (result.kind === "auth") {
        key.invalid = true;
      } else if (result.kind === "rate_limit" || result.kind === "quota") {
        const retryAfter = result.retryAfter ?? state.balancing.rateLimitCooldownSec;
        key.cooldownUntil = Date.now() + Math.max(0, retryAfter) * 1000;
      } else if (result.kind === "timeout" || result.kind === "server") {
        key.failures += 1;
        if (key.failures >= state.balancing.failureThreshold) {
          key.cooldownUntil = Date.now() + state.balancing.shortCooldownSec * 1000;
          key.failures = 0;
        }
      }
      saveSettings(state);
    }
  }

  if (lastFailure && !lastFailure.ok) return { error: errorLine(lastFailure) };
  const hasAnyKey = state.providers.some((provider) => provider.enabled && provider.keys.length > 0);
  if (!hasAnyKey) return { error: "No API key configured. Add an API key in Settings." };
  return { error: attemptedAny ? "All providers failed." : "No working API keys available." };
}
