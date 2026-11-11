import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { DEFAULT_SETTINGS, type Settings } from "./types";
import { loadSettings, saveSettings } from "./storage";

type SettingsContextValue = {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  reset: () => void;
};

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(() => loadSettings());

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => saveSettings({ ...prev, ...patch }));
  }, []);

  const reset = useCallback(() => {
    setSettings(saveSettings({ ...DEFAULT_SETTINGS }));
  }, []);

  const value = useMemo(() => ({ settings, update, reset }), [reset, settings, update]);

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    throw new Error("useSettings needs a SettingsProvider");
  }
  return ctx;
}
