export const STORAGE_KEY = "screen-answer-settings-v1";
export const CAMERAS_KEY = "screen-answer-cameras-v1";

export const PROVIDERS = [
  {
    id: "huggingface",
    name: "Hugging Face",
    defaultModel: "Qwen/Qwen3-VL-8B-Instruct",
    defaultInferenceProvider: "auto",
    defaultMaxOutputTokens: 1024,
    defaultTemperature: 0.1,
    enabled: true,
  },
] as const;

export type ProviderId = (typeof PROVIDERS)[number]["id"];

export type KeyState = {
  id: string;
  label: string;
  value: string;
  enabled: boolean;
  invalid: boolean;
  cooldownUntil: number;
  usageCount: number;
  failures: number;
};

export type ProviderSettings = {
  id: ProviderId;
  enabled: boolean;
  model: string;
  inferenceProvider: string;
  maxOutputTokens: number;
  temperature: number;
  rotation: number;
  keys: KeyState[];
};

export type Quality = "low" | "medium" | "high";
export type MultiQuestionMode = "all" | "main" | "rule";
export type AnswerFormatMode = "final" | "final-reason" | "custom";
export type InstructionPreset = { id: string; name: string; text: string };
export type TextSize = "sm" | "md" | "lg" | "xl";
export type Theme = "light" | "dark";
export type CameraFacing = "rear" | "front" | "device";

export type Settings = {
  providers: ProviderSettings[];
  balancing: {
    rateLimitCooldownSec: number;
    shortCooldownSec: number;
    failureThreshold: number;
  };
  multiQuestion: { mode: MultiQuestionMode; rule: string };
  answerFormat: { mode: AnswerFormatMode; custom: string };
  instructions: { presets: InstructionPreset[]; activeId: string };
  camera: { facing: CameraFacing; deviceId: string; quality: Quality };
  display: { textSize: TextSize; theme: Theme; autoClearSec: number };
};

export type CameraDevice = { id: string; label: string };

export function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function isValidKey(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.startsWith("hf_") && trimmed.length > 3 && !/\s/.test(trimmed);
}

export function createDefaultSettings(): Settings {
  return {
    providers: PROVIDERS.map((provider) => ({
      id: provider.id,
      enabled: provider.enabled,
      model: provider.defaultModel,
      inferenceProvider: provider.defaultInferenceProvider,
      maxOutputTokens: provider.defaultMaxOutputTokens,
      temperature: provider.defaultTemperature,
      rotation: 0,
      keys: [],
    })),
    balancing: {
      rateLimitCooldownSec: 60,
      shortCooldownSec: 20,
      failureThreshold: 2,
    },
    multiQuestion: { mode: "all", rule: "" },
    answerFormat: { mode: "final", custom: "" },
    instructions: {
      presets: [
        {
          id: "mcq",
          name: "MCQs",
          text: "Answer only the correct option letter or value. Do not explain. Do not restate the question.",
        },
        {
          id: "numerical",
          name: "Numerical",
          text: "Return only the final numerical value, with units if required. Do not show steps. Do not restate the question.",
        },
        {
          id: "short",
          name: "Short answer",
          text: "Return only the final short answer. Do not explain. Do not restate the question.",
        },
        {
          id: "theory",
          name: "Theory",
          text: "Return only the final answer. Include an explanation only if the answer itself requires it. Do not restate the question.",
        },
        {
          id: "document",
          name: "PDF / Document",
          text: "Read the document and return only the final answer. Do not explain. Do not restate the question.",
        },
      ],
      activeId: "mcq",
    },
    camera: { facing: "rear", deviceId: "", quality: "medium" },
    display: { textSize: "md", theme: "light", autoClearSec: 0 },
  };
}

function numberValue(value: unknown, fallback: number, min = 0, max = Number.POSITIVE_INFINITY): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function pickValue<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

function normalizeKey(raw: unknown): KeyState | null {
  if (!raw || typeof raw !== "object") return null;
  const key = raw as Partial<KeyState>;
  if (typeof key.id !== "string" || typeof key.value !== "string" || !isValidKey(key.value)) return null;
  const cooldownUntil = typeof key.cooldownUntil === "number" && key.cooldownUntil > Date.now() ? key.cooldownUntil : 0;
  return {
    id: key.id,
    label: typeof key.label === "string" ? key.label : "",
    value: key.value.trim(),
    enabled: key.enabled !== false,
    invalid: key.invalid === true,
    cooldownUntil,
    usageCount: Math.max(0, Math.round(numberValue(key.usageCount, 0))),
    failures: Math.max(0, Math.round(numberValue(key.failures, 0))),
  };
}

export function loadSettings(): Settings {
  const defaults = createDefaultSettings();
  if (typeof window === "undefined") return defaults;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<Settings> | null;
    if (!parsed || typeof parsed !== "object") return defaults;

    const providers: ProviderSettings[] = [];
    if (Array.isArray(parsed.providers)) {
      for (const saved of parsed.providers) {
        if (!saved || typeof saved.id !== "string") continue;
        const base = defaults.providers.find((provider) => provider.id === saved.id);
        if (!base || providers.some((provider) => provider.id === saved.id)) continue;
        const keys = Array.isArray(saved.keys)
          ? saved.keys.map(normalizeKey).filter((key): key is KeyState => key !== null)
          : [];
        providers.push({
          id: base.id,
          enabled: typeof saved.enabled === "boolean" ? saved.enabled : base.enabled,
          model: typeof saved.model === "string" ? saved.model : base.model,
          inferenceProvider:
            typeof saved.inferenceProvider === "string" && saved.inferenceProvider.trim()
              ? saved.inferenceProvider.trim()
              : base.inferenceProvider,
          maxOutputTokens: Math.round(numberValue(saved.maxOutputTokens, base.maxOutputTokens, 1)),
          temperature: numberValue(saved.temperature, base.temperature, 0, 2),
          rotation: Math.max(0, Math.floor(numberValue(saved.rotation, 0))),
          keys,
        });
      }
    }
    for (const base of defaults.providers) {
      if (!providers.some((provider) => provider.id === base.id)) providers.push(base);
    }

    const savedPresets = Array.isArray(parsed.instructions?.presets)
      ? parsed.instructions.presets.filter(
          (preset): preset is InstructionPreset =>
            !!preset && typeof preset.id === "string" && typeof preset.name === "string" && typeof preset.text === "string"
        )
      : [];
    const presets = savedPresets.length ? savedPresets : defaults.instructions.presets;
    const activeId = presets.some((preset) => preset.id === parsed.instructions?.activeId)
      ? (parsed.instructions?.activeId as string)
      : presets[0].id;

    const balancing = parsed.balancing ?? defaults.balancing;
    const multiQuestion = parsed.multiQuestion ?? defaults.multiQuestion;
    const answerFormat = parsed.answerFormat ?? defaults.answerFormat;
    const camera = parsed.camera ?? defaults.camera;
    const display = parsed.display ?? defaults.display;

    return {
      providers,
      balancing: {
        rateLimitCooldownSec: numberValue(balancing.rateLimitCooldownSec, defaults.balancing.rateLimitCooldownSec, 1),
        shortCooldownSec: numberValue(balancing.shortCooldownSec, defaults.balancing.shortCooldownSec, 1),
        failureThreshold: Math.round(numberValue(balancing.failureThreshold, defaults.balancing.failureThreshold, 1)),
      },
      multiQuestion: {
        mode: pickValue(multiQuestion.mode, ["all", "main", "rule"], defaults.multiQuestion.mode),
        rule: typeof multiQuestion.rule === "string" ? multiQuestion.rule : defaults.multiQuestion.rule,
      },
      answerFormat: {
        mode: pickValue(answerFormat.mode, ["final", "final-reason", "custom"], defaults.answerFormat.mode),
        custom: typeof answerFormat.custom === "string" ? answerFormat.custom : defaults.answerFormat.custom,
      },
      instructions: { presets, activeId },
      camera: {
        facing: pickValue(camera.facing, ["rear", "front", "device"], defaults.camera.facing),
        deviceId: typeof camera.deviceId === "string" ? camera.deviceId : defaults.camera.deviceId,
        quality: pickValue(camera.quality, ["low", "medium", "high"], defaults.camera.quality),
      },
      display: {
        textSize: pickValue(display.textSize, ["sm", "md", "lg", "xl"], defaults.display.textSize),
        theme: pickValue(display.theme, ["light", "dark"], defaults.display.theme),
        autoClearSec: numberValue(display.autoClearSec, defaults.display.autoClearSec, 0),
      },
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {}
}

export function loadCameras(): CameraDevice[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(CAMERAS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CameraDevice =>
        !!item && typeof item === "object" && typeof (item as CameraDevice).id === "string" && typeof (item as CameraDevice).label === "string"
    );
  } catch {
    return [];
  }
}

export function saveCameras(devices: CameraDevice[]): void {
  try {
    localStorage.setItem(CAMERAS_KEY, JSON.stringify(devices));
  } catch {}
}
