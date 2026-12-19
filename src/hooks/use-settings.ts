"use client";

import { useCallback, useEffect, useState } from "react";
import { createDefaultSettings, loadSettings, saveSettings, STORAGE_KEY, type Settings } from "@/lib/settings";

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(createDefaultSettings);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const sync = () => setSettings(loadSettings());
    const timer = window.setTimeout(() => {
      sync();
      setReady(true);
    }, 0);
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === STORAGE_KEY) sync();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    document.documentElement.classList.toggle("dark", settings.display.theme === "dark");
  }, [ready, settings.display.theme]);

  const update = useCallback((mutate: (draft: Settings) => void) => {
    setSettings((previous) => {
      const next = structuredClone(previous);
      mutate(next);
      saveSettings(next);
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    const next = createDefaultSettings();
    saveSettings(next);
    setSettings(next);
  }, []);

  return { settings, update, reset, ready };
}
