import {
  InferenceClient,
  InferenceClientHubApiError,
  InferenceClientInputError,
  InferenceClientProviderApiError,
  InferenceClientRoutingError,
} from "@huggingface/inference";
import { ProviderError } from "@/lib/errors";
import type { AnswerFormatMode, MultiQuestionMode } from "@/lib/settings";

export type ReadImageInput = {
  model: string;
  inferenceProvider: string;
  maxOutputTokens: number;
  temperature: number;
  image: string;
  instruction: string;
  multiQuestion: { mode: MultiQuestionMode; rule: string };
  answerFormat: { mode: AnswerFormatMode; custom: string };
  signal: AbortSignal;
};

export function createClient(apiKey: string): InferenceClient {
  return new InferenceClient(apiKey, { retry_on_error: false });
}

function buildPrompt(input: ReadImageInput): string {
  const parts: string[] = [];
  if (input.instruction.trim()) parts.push(input.instruction.trim());
  parts.push("Read every visible question, option, equation, diagram, and label carefully from the image.");
  if (input.multiQuestion.mode === "all") {
    parts.push("Answer every visible question, numbered.");
  } else if (input.multiQuestion.mode === "main") {
    parts.push("Answer only the main or most prominent question.");
  } else if (input.multiQuestion.rule.trim()) {
    parts.push(`Answer only questions matching this rule: ${input.multiQuestion.rule.trim()}`);
  }
  if (input.answerFormat.mode === "final") {
    parts.push("Answer format: final answer only.");
  } else if (input.answerFormat.mode === "final-reason") {
    parts.push("Answer format: final answer followed by a one-line reason.");
  } else if (input.answerFormat.custom.trim()) {
    parts.push(`Answer format: ${input.answerFormat.custom.trim()}`);
  }
  parts.push("Output only the answers, one per line. Do not add extra commentary.");
  return parts.join("\n\n");
}

function retryAfterFromBody(body: unknown): number | undefined {
  if (!body || typeof body !== "object") return undefined;
  const record = body as Record<string, unknown>;
  const raw = record.retry_after ?? record.retryAfter;
  const value = typeof raw === "string" ? Number(raw) : raw;
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.ceil(value)) : undefined;
}

function extractBodyMessage(body: unknown): string | undefined {
  if (typeof body === "string" && body.trim()) return body.trim().slice(0, 200);
  if (!body || typeof body !== "object") return undefined;
  const record = body as Record<string, unknown>;
  const candidates = [
    typeof record.error === "object" && record.error !== null
      ? (record.error as Record<string, unknown>).message
      : record.error,
    record.detail,
    record.message,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim().slice(0, 200);
  }
  return undefined;
}

function errorFromStatus(status: number, body: unknown): ProviderError {
  const retryAfter = retryAfterFromBody(body);
  const detail = extractBodyMessage(body);
  if (status === 402) return new ProviderError("quota", detail || "API credits or quota exceeded.", retryAfter);
  if (status === 429) return new ProviderError("rate_limit", detail || "Rate limit exceeded. Try again shortly.", retryAfter);
  if (status === 401) return new ProviderError("auth", detail || "Invalid API key.");
  if (status === 403) return new ProviderError("auth", detail || "API key lacks Inference Providers permission.");
  if (status === 408 || status === 504) return new ProviderError("timeout", detail || "Provider timed out.");
  if (status >= 500) return new ProviderError("server", detail || `Provider server error (${status}).`);
  return new ProviderError("bad_request", detail || "Model unavailable or does not support images.");
}

function mapError(error: unknown): ProviderError {
  if (error instanceof ProviderError) return error;
  if (error instanceof InferenceClientProviderApiError || error instanceof InferenceClientHubApiError) {
    return errorFromStatus(error.httpResponse.status, error.httpResponse.body);
  }
  if (error instanceof InferenceClientInputError) return new ProviderError("bad_request", error.message);
  if (error instanceof InferenceClientRoutingError) return new ProviderError("server", error.message);
  if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
    return new ProviderError("timeout", "Provider timed out.");
  }
  if (error instanceof TypeError) return new ProviderError("network", "Network unavailable.");
  return new ProviderError("server", error instanceof Error ? error.message : "Provider request failed.");
}

function normalizeText(raw: string): string {
  return raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

function contentText(result: { choices?: Array<{ message?: { content?: unknown } }> }): string {
  const content = result.choices?.[0]?.message?.content;
  let text = "";
  if (typeof content === "string") {
    text = content;
  } else if (Array.isArray(content)) {
    text = content
      .map((part) => (part && typeof part === "object" && "text" in part && typeof part.text === "string" ? part.text : ""))
      .join("");
  }
  const cleaned = normalizeText(text);
  if (!cleaned) {
    throw new ProviderError("server", "Provider returned an empty response.");
  }
  return cleaned;
}

export async function readImageFromProvider(client: InferenceClient, input: ReadImageInput): Promise<string> {
  const model = input.model.trim();
  if (!model) throw new ProviderError("bad_request", "No model configured in Settings.");
  const rawProvider = input.inferenceProvider.trim();
  const provider = model.includes(":") ? "auto" : rawProvider || "auto";

  try {
    const result = await client.chatCompletion(
      {
        model,
        provider,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: buildPrompt(input) },
              { type: "image_url", image_url: { url: input.image } },
            ],
          },
        ],
        max_tokens: input.maxOutputTokens,
        temperature: input.temperature,
      },
      { signal: input.signal, retry_on_error: false }
    );
    return contentText(result);
  } catch (error) {
    throw mapError(error);
  }
}
