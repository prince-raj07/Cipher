"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  BookOpenText,
  Camera as CameraIcon,
  ChevronDown,
  ChevronUp,
  KeyRound,
  ListChecks,
  MessageSquareText,
  Monitor,
  Moon,
  Plus,
  RotateCcw,
  ShieldAlert,
  Sun,
  Trash2,
} from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useSettings } from "@/hooks/use-settings";
import { getKeyStatus } from "@/lib/balance";
import {
  isValidKey,
  loadCameras,
  newId,
  PROVIDERS,
  saveCameras,
  type CameraDevice,
  type CameraFacing,
  type KeyState,
  type ProviderSettings,
  type Quality,
  type Settings,
  type TextSize,
  type Theme,
} from "@/lib/settings";
import { cn } from "@/lib/utils";

type Update = (mutate: (draft: Settings) => void) => void;

const fieldLabelClass = "text-xs font-medium tracking-wide text-muted-foreground";
const fieldClass =
  "h-11 rounded-none px-3 text-base data-[size=default]:h-11 md:px-2.5 md:text-sm lg:h-9 lg:data-[size=default]:h-9";

const sizeOptions: { label: string; value: TextSize }[] = [
  { label: "Small", value: "sm" },
  { label: "Medium", value: "md" },
  { label: "Large", value: "lg" },
  { label: "Extra large", value: "xl" },
];

const themeOptions: { label: string; value: Theme; icon: typeof Sun }[] = [
  { label: "Light", value: "light", icon: Sun },
  { label: "Dark", value: "dark", icon: Moon },
];

const qualityOptions: { label: string; value: Quality }[] = [
  { label: "Low", value: "low" },
  { label: "Medium", value: "medium" },
  { label: "High", value: "high" },
];

const cameraOptions: { label: string; value: CameraFacing }[] = [
  { label: "Rear", value: "rear" },
  { label: "Front", value: "front" },
  { label: "Specific device", value: "device" },
];

function maskKey(value: string): string {
  if (value.length <= 4) return "••••••";
  return `••••••${value.slice(-4)}`;
}

function SectionTitle({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <CardTitle className="flex items-center gap-2.5 text-[0.95rem] font-semibold tracking-tight sm:text-base">
      <span
        aria-hidden="true"
        className="flex size-8 shrink-0 items-center justify-center rounded-none border border-border bg-muted/60 text-foreground [&_svg]:size-4"
      >
        {icon}
      </span>
      {children}
    </CardTitle>
  );
}

function NumberField({
  id,
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className={fieldLabelClass}>
        {label}
      </Label>
      <Input
        id={id}
        type="number"
        inputMode={step && !Number.isInteger(step) ? "decimal" : "numeric"}
        min={min}
        max={max}
        step={step}
        value={draft ?? String(value)}
        className={fieldClass}
        onChange={(event) => {
          const raw = event.target.value;
          setDraft(raw);
          const parsed = Number(raw);
          if (raw.trim() !== "" && Number.isFinite(parsed) && parsed >= min && (max === undefined || parsed <= max)) {
            onChange(parsed);
          }
        }}
        onBlur={() => setDraft(null)}
      />
    </div>
  );
}

function RadioOption({ value, label, selected }: { value: string; label: string; selected: boolean }) {
  return (
    <label
      className={cn(
        "flex min-h-12 cursor-pointer items-start gap-3 rounded-none border px-3.5 py-3 text-sm leading-snug transition-colors outline-none has-[:focus-visible]:border-ring has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/40 sm:min-h-11 sm:py-2.5",
        selected
          ? "border-foreground bg-foreground/[0.04] text-foreground dark:bg-foreground/[0.06]"
          : "border-border bg-card hover:bg-muted/40"
      )}
    >
      <RadioGroupItem value={value} className="mt-0.5" />
      <span>{label}</span>
    </label>
  );
}

export default function SettingsPage() {
  const { settings, update, reset, ready } = useSettings();
  const [now, setNow] = useState(0);
  const [resetOpen, setResetOpen] = useState(false);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = requestAnimationFrame(tick);
    const timer = setInterval(tick, 1000);
    return () => {
      cancelAnimationFrame(first);
      clearInterval(timer);
    };
  }, []);

  if (!ready || !now) return <div className="min-h-dvh bg-background" />;

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b border-border bg-background/90 pt-[env(safe-area-inset-top)] backdrop-blur-xl supports-[backdrop-filter]:bg-background/80">
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center gap-2 px-3 sm:gap-2.5 sm:px-6 lg:px-8">
          <Link
            href="/"
            aria-label="Back to capture"
            className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "size-11 rounded-none")}
          >
            <ArrowLeft className="size-5" aria-hidden="true" />
          </Link>
          <h1 className="text-lg font-semibold tracking-[-0.02em] sm:text-xl">Settings</h1>
          <AlertDialog open={resetOpen} onOpenChange={setResetOpen}>
            <AlertDialogTrigger
              render={<Button variant="outline" size="sm" className="ml-auto h-11 rounded-none px-4 lg:h-9 lg:px-3.5" />}
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              <span className="sm:hidden">Reset</span>
              <span className="hidden sm:inline">Reset to defaults</span>
            </AlertDialogTrigger>
            <AlertDialogContent className="w-[calc(100%-2rem)] rounded-none">
              <AlertDialogHeader>
                <AlertDialogTitle>Reset all settings?</AlertDialogTitle>
                <AlertDialogDescription>
                  This clears providers, API keys and all preferences stored on this device.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel className="h-11 sm:h-10">Cancel</AlertDialogCancel>
                <AlertDialogAction
                  className="h-11 sm:h-10"
                  onClick={() => {
                    reset();
                    setResetOpen(false);
                  }}
                >
                  Reset
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-3.5 py-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:gap-5 sm:px-6 sm:py-6 lg:gap-6 lg:px-8 lg:py-8">
        <ProvidersSection settings={settings} update={update} now={now} />
        <div className="grid gap-4 sm:gap-5 md:grid-cols-2 lg:gap-6">
          <QuestionsSection settings={settings} update={update} />
          <FormatSection settings={settings} update={update} />
        </div>
        <InstructionsSection settings={settings} update={update} />
        <div className="grid gap-4 sm:gap-5 md:grid-cols-2 lg:gap-6">
          <CameraSection settings={settings} update={update} />
          <DisplaySection settings={settings} update={update} />
        </div>
      </main>
    </div>
  );
}

function ProvidersSection({ settings, update, now }: { settings: Settings; update: Update; now: number }) {
  const move = (index: number, direction: -1 | 1) => {
    update((draft) => {
      const target = index + direction;
      if (target < 0 || target >= draft.providers.length) return;
      [draft.providers[index], draft.providers[target]] = [draft.providers[target], draft.providers[index]];
    });
  };

  return (
    <Card className="rounded-none">
      <CardHeader className="gap-1.5">
        <SectionTitle icon={<KeyRound />}>Providers &amp; API keys</SectionTitle>
        <CardDescription className="text-pretty">
          Requests use enabled providers in priority order with round-robin keys. Hugging Face tokens need the Inference
          Providers permission and a vision-language model that supports chat completion.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-start gap-2.5 rounded-none border border-border bg-muted/35 px-3.5 py-3 text-xs leading-relaxed text-muted-foreground">
          <ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <p>API keys are stored only in this browser. Anyone with access to this device can read them.</p>
        </div>

        <div className="grid gap-3 md:grid-cols-2 lg:gap-4">
          {settings.providers.map((provider, index) => (
            <ProviderCard
              key={provider.id}
              provider={provider}
              index={index}
              total={settings.providers.length}
              update={update}
              now={now}
              onMove={move}
            />
          ))}
        </div>

        <Separator />

        <div className="rounded-none border border-border bg-muted/20 p-3.5 sm:p-4">
          <div className="mb-3">
            <p className="text-sm font-semibold tracking-tight">Failover defaults</p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              Used when a provider does not return its own retry time.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3 sm:gap-3">
            <NumberField
              id="rate-cooldown"
              label="Rate-limit cooldown (s)"
              value={settings.balancing.rateLimitCooldownSec}
              min={1}
              onChange={(value) => update((draft) => void (draft.balancing.rateLimitCooldownSec = value))}
            />
            <NumberField
              id="short-cooldown"
              label="Short cooldown (s)"
              value={settings.balancing.shortCooldownSec}
              min={1}
              onChange={(value) => update((draft) => void (draft.balancing.shortCooldownSec = value))}
            />
            <NumberField
              id="failure-threshold"
              label="Failures before cooldown"
              value={settings.balancing.failureThreshold}
              min={1}
              onChange={(value) => update((draft) => void (draft.balancing.failureThreshold = Math.max(1, Math.round(value))))}
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function ProviderCard({
  provider,
  index,
  total,
  update,
  now,
  onMove,
}: {
  provider: ProviderSettings;
  index: number;
  total: number;
  update: Update;
  now: number;
  onMove: (index: number, direction: -1 | 1) => void;
}) {
  const [label, setLabel] = useState("");
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const meta = PROVIDERS.find((item) => item.id === provider.id);
  const defaultModel = meta?.defaultModel;
  const defaultInferenceProvider = meta?.defaultInferenceProvider ?? "auto";
  const name = meta?.name ?? provider.id;

  const updateProvider = (mutate: (draft: ProviderSettings) => void) => {
    update((draft) => {
      const target = draft.providers.find((item) => item.id === provider.id);
      if (target) mutate(target);
    });
  };

  const addKey = () => {
    const trimmed = value.trim();
    if (!trimmed) return;
    if (!isValidKey(trimmed)) {
      setError("Hugging Face tokens must start with hf_.");
      return;
    }
    updateProvider((draft) => {
      draft.keys.push({
        id: newId(),
        label: label.trim(),
        value: trimmed,
        enabled: true,
        invalid: false,
        cooldownUntil: 0,
        usageCount: 0,
        failures: 0,
      });
    });
    setLabel("");
    setValue("");
    setError("");
  };

  return (
    <div
      className={cn(
        "flex flex-col rounded-none border p-3.5 transition-colors sm:p-4",
        provider.enabled ? "border-border bg-card" : "border-border/70 bg-muted/25"
      )}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.9375rem] leading-6 font-semibold tracking-tight">{name}</p>
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            Priority {index + 1}
            {provider.keys.length > 0 && ` · ${provider.keys.length} ${provider.keys.length === 1 ? "key" : "keys"}`}
          </p>
        </div>
        <div className="flex shrink-0 items-center">
          <Button
            variant="ghost"
            size="icon"
            disabled={index === 0}
            onClick={() => onMove(index, -1)}
            aria-label={`Move ${name} up`}
            className="size-11 rounded-none text-muted-foreground lg:size-9"
          >
            <ChevronUp />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            disabled={index === total - 1}
            onClick={() => onMove(index, 1)}
            aria-label={`Move ${name} down`}
            className="size-11 rounded-none text-muted-foreground lg:size-9"
          >
            <ChevronDown />
          </Button>
          <Switch
            checked={provider.enabled}
            onCheckedChange={(checked) => updateProvider((draft) => void (draft.enabled = checked))}
            aria-label={`Enable ${name}`}
            className="ml-1.5 after:-inset-x-1.5 after:-inset-y-3.5"
          />
        </div>
      </div>

      <div className="mt-3.5 space-y-1.5 lg:mt-3">
        <Label htmlFor={`model-${provider.id}`} className={fieldLabelClass}>
          Model
        </Label>
        <Input
          id={`model-${provider.id}`}
          value={provider.model}
          onChange={(event) => updateProvider((draft) => void (draft.model = event.target.value))}
          placeholder={defaultModel}
          autoComplete="off"
          spellCheck={false}
          className={fieldClass}
        />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor={`inference-provider-${provider.id}`} className={fieldLabelClass}>
            Inference provider
          </Label>
          <Input
            id={`inference-provider-${provider.id}`}
            value={provider.inferenceProvider}
            onChange={(event) => updateProvider((draft) => void (draft.inferenceProvider = event.target.value))}
            placeholder={defaultInferenceProvider}
            autoComplete="off"
            spellCheck={false}
            className={fieldClass}
          />
        </div>
        <NumberField
          id={`max-tokens-${provider.id}`}
          label="Max output tokens"
          value={provider.maxOutputTokens}
          min={1}
          step={1}
          onChange={(next) => updateProvider((draft) => void (draft.maxOutputTokens = Math.round(next)))}
        />
        <NumberField
          id={`temperature-${provider.id}`}
          label="Temperature"
          value={provider.temperature}
          min={0}
          max={2}
          step={0.1}
          onChange={(next) => updateProvider((draft) => void (draft.temperature = next))}
        />
      </div>

      <div className="mt-4 flex-1 space-y-2.5 lg:mt-3.5">
        <p className="text-xs font-medium text-muted-foreground">API keys</p>

        {provider.keys.length === 0 && (
          <div className="flex items-center gap-2 rounded-none border border-dashed border-border px-3 py-2.5 text-xs text-muted-foreground">
            <KeyRound aria-hidden="true" className="size-3.5 shrink-0" />
            No keys added yet.
          </div>
        )}
        {provider.keys.length > 0 && (
          <div className="space-y-2">
            {provider.keys.map((key) => (
              <KeyRow key={key.id} providerId={provider.id} apiKey={key} update={update} now={now} />
            ))}
          </div>
        )}

        <form
          className="grid gap-2 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            addKey();
          }}
        >
          <Input
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            placeholder="Label (optional)"
            aria-label="Key label"
            autoComplete="off"
            className={fieldClass}
          />
          <Input
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              if (error) setError("");
            }}
            placeholder="Paste token (hf_...)"
            aria-label="API key"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${provider.id}-key-error` : undefined}
            type="password"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            className={fieldClass}
          />
          <Button
            type="submit"
            variant="outline"
            className="h-11 w-full rounded-none sm:col-span-2 md:col-span-1 lg:col-span-2 lg:h-9"
          >
            <Plus aria-hidden="true" />
            Add key
          </Button>
          {error && (
            <p
              id={`${provider.id}-key-error`}
              role="alert"
              className="text-xs text-destructive sm:col-span-2 md:col-span-1 lg:col-span-2"
            >
              {error}
            </p>
          )}
        </form>
      </div>
    </div>
  );
}

function KeyRow({
  providerId,
  apiKey,
  update,
  now,
}: {
  providerId: string;
  apiKey: KeyState;
  update: Update;
  now: number;
}) {
  const status = getKeyStatus(apiKey, now);
  const statusLabel =
    status.state === "cooling"
      ? `Cooling down · ${status.secondsLeft}s`
      : status.state === "active"
        ? "Active"
        : status.state === "invalid"
          ? "Invalid"
          : "Disabled";

  const updateKey = (mutate: (key: KeyState) => void) => {
    update((draft) => {
      const provider = draft.providers.find((item) => item.id === providerId);
      const key = provider?.keys.find((item) => item.id === apiKey.id);
      if (key) mutate(key);
    });
  };

  return (
    <div className="rounded-none border border-border bg-background/80 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate font-mono text-[0.8125rem] leading-5 font-medium tracking-tight">
            {maskKey(apiKey.value)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            {apiKey.usageCount} {apiKey.usageCount === 1 ? "use" : "uses"}
          </p>
        </div>
        <Badge
          variant={status.state === "invalid" ? "destructive" : status.state === "active" ? "default" : "secondary"}
          className="mt-0.5 h-5 shrink-0 px-2 font-mono text-[0.6875rem] font-medium tabular-nums"
        >
          {statusLabel}
        </Badge>
      </div>
      <div className="mt-2.5 flex items-center gap-2">
        <Input
          value={apiKey.label}
          onChange={(event) => updateKey((key) => void (key.label = event.target.value))}
          placeholder="Label"
          aria-label="Key label"
          className="h-11 min-w-0 flex-1 rounded-none px-3 text-base md:text-sm lg:h-9 lg:px-2.5"
        />
        <Switch
          size="sm"
          checked={apiKey.enabled}
          onCheckedChange={(checked) =>
            updateKey((key) => {
              key.enabled = checked;
              if (checked) {
                key.invalid = false;
                key.cooldownUntil = 0;
                key.failures = 0;
              }
            })
          }
          aria-label="Enable key"
          className="mx-0.5 after:-inset-x-2.5 after:-inset-y-4"
        />
        <Button
          variant="ghost"
          size="icon"
          onClick={() =>
            update((draft) => {
              const provider = draft.providers.find((item) => item.id === providerId);
              if (provider) provider.keys = provider.keys.filter((item) => item.id !== apiKey.id);
            })
          }
          aria-label="Delete key"
          className="size-11 shrink-0 rounded-none text-muted-foreground hover:text-destructive lg:size-9"
        >
          <Trash2 />
        </Button>
      </div>
    </div>
  );
}

function QuestionsSection({ settings, update }: { settings: Settings; update: Update }) {
  const mode = settings.multiQuestion.mode;
  return (
    <Card className="h-full rounded-none">
      <CardHeader className="gap-1.5">
        <SectionTitle icon={<ListChecks />}>Multi-question handling</SectionTitle>
        <CardDescription className="text-pretty">Choose which visible questions receive answers.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <RadioGroup
          value={mode}
          onValueChange={(value) => {
            if (value === "all" || value === "main" || value === "rule") {
              update((draft) => void (draft.multiQuestion.mode = value));
            }
          }}
          className="gap-2"
        >
          <RadioOption value="all" label="Answer all visible questions, numbered." selected={mode === "all"} />
          <RadioOption
            value="main"
            label="Answer only the main or most prominent question."
            selected={mode === "main"}
          />
          <RadioOption value="rule" label="Answer only questions matching a rule." selected={mode === "rule"} />
        </RadioGroup>
        {mode === "rule" && (
          <div className="space-y-1.5 pt-1">
            <Label htmlFor="question-rule" className={fieldLabelClass}>
              Rule
            </Label>
            <Input
              id="question-rule"
              value={settings.multiQuestion.rule}
              onChange={(event) => update((draft) => void (draft.multiQuestion.rule = event.target.value))}
              placeholder="e.g. only Question 5"
              aria-label="Question rule"
              className={fieldClass}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function FormatSection({ settings, update }: { settings: Settings; update: Update }) {
  const mode = settings.answerFormat.mode;
  return (
    <Card className="h-full rounded-none">
      <CardHeader className="gap-1.5">
        <SectionTitle icon={<MessageSquareText />}>Answer format</SectionTitle>
        <CardDescription className="text-pretty">Control how much detail the answer includes.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <RadioGroup
          value={mode}
          onValueChange={(value) => {
            if (value === "final" || value === "final-reason" || value === "custom") {
              update((draft) => void (draft.answerFormat.mode = value));
            }
          }}
          className="gap-2"
        >
          <RadioOption
            value="final"
            label="Final answer only (option letter or value)."
            selected={mode === "final"}
          />
          <RadioOption
            value="final-reason"
            label="Final answer plus a one-line reason."
            selected={mode === "final-reason"}
          />
          <RadioOption value="custom" label="Custom format." selected={mode === "custom"} />
        </RadioGroup>
        {mode === "custom" && (
          <div className="space-y-1.5 pt-1">
            <Label htmlFor="custom-format" className={fieldLabelClass}>
              Custom format
            </Label>
            <Textarea
              id="custom-format"
              value={settings.answerFormat.custom}
              onChange={(event) => update((draft) => void (draft.answerFormat.custom = event.target.value))}
              placeholder="Describe the answer format..."
              aria-label="Custom answer format"
              className="min-h-24 rounded-none px-3 py-2.5"
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function InstructionsSection({ settings, update }: { settings: Settings; update: Update }) {
  const { presets, activeId } = settings.instructions;
  const active = presets.find((preset) => preset.id === activeId) ?? presets[0];

  const addPreset = () => {
    const id = newId();
    update((draft) => {
      draft.instructions.presets.push({
        id,
        name: "New preset",
        text: "Answer only the final answer. Do not explain. Do not restate the question.",
      });
      draft.instructions.activeId = id;
    });
  };

  const removePreset = () => {
    if (presets.length <= 1 || !active) return;
    update((draft) => {
      draft.instructions.presets = draft.instructions.presets.filter((preset) => preset.id !== active.id);
      if (draft.instructions.activeId === active.id) draft.instructions.activeId = draft.instructions.presets[0].id;
    });
  };

  if (!active) return null;

  return (
    <Card className="rounded-none">
      <CardHeader className="gap-1.5">
        <SectionTitle icon={<BookOpenText />}>Custom instructions</SectionTitle>
        <CardDescription className="text-pretty">The active preset is sent with every capture.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 lg:grid-cols-[minmax(0,21rem)_minmax(0,1fr)] lg:gap-6">
        <div className="space-y-3.5 lg:space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="instruction-preset" className={fieldLabelClass}>
              Preset
            </Label>
            <div className="flex items-center gap-2">
              <Select
                items={presets.map((preset) => ({ label: preset.name, value: preset.id }))}
                value={active.id}
                onValueChange={(value) => {
                  if (typeof value === "string") update((draft) => void (draft.instructions.activeId = value));
                }}
              >
                <SelectTrigger id="instruction-preset" className={cn("min-w-0 flex-1", fieldClass)}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {presets.map((preset) => (
                      <SelectItem key={preset.id} value={preset.id}>
                        {preset.name}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <Button
                variant="outline"
                onClick={addPreset}
                className="h-11 shrink-0 rounded-none px-3.5 lg:h-9"
              >
                <Plus aria-hidden="true" />
                New
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={removePreset}
                disabled={presets.length <= 1}
                aria-label="Delete preset"
                className="size-11 shrink-0 rounded-none text-muted-foreground hover:text-destructive lg:size-9"
              >
                <Trash2 />
              </Button>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="instruction-name" className={fieldLabelClass}>
              Preset name
            </Label>
            <Input
              id="instruction-name"
              value={active.name}
              onChange={(event) =>
                update((draft) => {
                  const preset = draft.instructions.presets.find((item) => item.id === active.id);
                  if (preset) preset.name = event.target.value;
                })
              }
              className={fieldClass}
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="instruction-text" className={fieldLabelClass}>
            Instructions
          </Label>
          <Textarea
            id="instruction-text"
            value={active.text}
            onChange={(event) =>
              update((draft) => {
                const preset = draft.instructions.presets.find((item) => item.id === active.id);
                if (preset) preset.text = event.target.value;
              })
            }
            className="min-h-40 rounded-none px-3 py-2.5 lg:min-h-44"
          />
        </div>
      </CardContent>
    </Card>
  );
}

function CameraSection({ settings, update }: { settings: Settings; update: Update }) {
  const [devices, setDevices] = useState<CameraDevice[]>(loadCameras);

  useEffect(() => {
    navigator.mediaDevices
      ?.enumerateDevices()
      .then((list) => {
        const found = list
          .filter((device) => device.kind === "videoinput" && device.deviceId)
          .map((device, index) => ({ id: device.deviceId, label: device.label || `Camera ${index + 1}` }));
        if (found.length) {
          setDevices(found);
          saveCameras(found);
        }
      })
      .catch(() => {});
  }, []);

  const camera = settings.camera;
  const deviceOptions = devices.map((device) => ({ label: device.label, value: device.id }));

  return (
    <Card className="h-full rounded-none">
      <CardHeader className="gap-1.5">
        <SectionTitle icon={<CameraIcon />}>Camera</SectionTitle>
        <CardDescription className="text-pretty">Used for the live preview and captured frame.</CardDescription>
      </CardHeader>
      <CardContent className="grid content-start gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="camera-facing" className={fieldLabelClass}>
            Camera
          </Label>
          <Select
            items={cameraOptions}
            value={camera.facing}
            onValueChange={(value) => {
              if (value === "rear" || value === "front" || value === "device") {
                update((draft) => {
                  draft.camera.facing = value;
                  if (value === "device" && !draft.camera.deviceId) draft.camera.deviceId = devices[0]?.id ?? "";
                });
              }
            }}
          >
            <SelectTrigger id="camera-facing" className={cn("w-full", fieldClass)}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {cameraOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
        {camera.facing === "device" && (
          <div className="space-y-1.5">
            <Label htmlFor="camera-device" className={fieldLabelClass}>
              Device
            </Label>
            <Select
              items={deviceOptions}
              value={camera.deviceId || null}
              onValueChange={(value) => {
                if (typeof value === "string") update((draft) => void (draft.camera.deviceId = value));
              }}
              disabled={deviceOptions.length === 0}
            >
              <SelectTrigger id="camera-device" className={cn("w-full", fieldClass)}>
                <SelectValue placeholder={deviceOptions.length ? "Select a camera" : "No cameras found"} />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {deviceOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="camera-quality" className={fieldLabelClass}>
            Image quality
          </Label>
          <Select
            items={qualityOptions}
            value={camera.quality}
            onValueChange={(value) => {
              if (value === "low" || value === "medium" || value === "high") {
                update((draft) => void (draft.camera.quality = value));
              }
            }}
          >
            <SelectTrigger id="camera-quality" className={cn("w-full", fieldClass)}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {qualityOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
      </CardContent>
    </Card>
  );
}

function DisplaySection({ settings, update }: { settings: Settings; update: Update }) {
  return (
    <Card className="h-full rounded-none">
      <CardHeader className="gap-1.5">
        <SectionTitle icon={<Monitor />}>Display</SectionTitle>
        <CardDescription className="text-pretty">Controls how answers look on the capture screen.</CardDescription>
      </CardHeader>
      <CardContent className="grid content-start gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="display-size" className={fieldLabelClass}>
            Answer text size
          </Label>
          <Select
            items={sizeOptions}
            value={settings.display.textSize}
            onValueChange={(value) => {
              if (value === "sm" || value === "md" || value === "lg" || value === "xl") {
                update((draft) => void (draft.display.textSize = value));
              }
            }}
          >
            <SelectTrigger id="display-size" className={cn("w-full", fieldClass)}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {sizeOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label id="display-theme-label" className={fieldLabelClass}>
            Theme
          </Label>
          <div
            id="display-theme"
            role="group"
            aria-labelledby="display-theme-label"
            className="grid grid-cols-2 gap-2"
          >
            {themeOptions.map((option) => {
              const Icon = option.icon;
              const selected = settings.display.theme === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => update((draft) => void (draft.display.theme = option.value))}
                  className={cn(
                    "inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-none border text-sm font-medium outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 lg:h-9",
                    selected
                      ? "border-foreground bg-foreground/[0.05] text-foreground"
                      : "border-input bg-background text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                  )}
                >
                  <Icon aria-hidden="true" className="size-4" />
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <NumberField
            id="auto-clear"
            label="Auto-clear answer after (seconds, 0 = off)"
            value={settings.display.autoClearSec}
            min={0}
            onChange={(value) => update((draft) => void (draft.display.autoClearSec = value))}
          />
        </div>
      </CardContent>
    </Card>
  );
}
