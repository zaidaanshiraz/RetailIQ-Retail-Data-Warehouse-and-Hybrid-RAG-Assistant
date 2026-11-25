"use client";

import { createContext, useCallback, useContext, useState } from "react";

type CopilotContextValue = {
  isOpen: boolean;
  pendingPrompt: string | null;
  contextHint: string | null;
  openCopilot: (prompt?: string, hint?: string) => void;
  closeCopilot: () => void;
  clearPendingPrompt: () => void;
};

const CopilotContext = createContext<CopilotContextValue>({
  isOpen: false,
  pendingPrompt: null,
  contextHint: null,
  openCopilot: () => undefined,
  closeCopilot: () => undefined,
  clearPendingPrompt: () => undefined,
});

export function CopilotProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);
  const [contextHint, setContextHint] = useState<string | null>(null);

  const openCopilot = useCallback((prompt?: string, hint?: string) => {
    if (prompt) setPendingPrompt(prompt);
    if (hint) setContextHint(hint);
    setIsOpen(true);
  }, []);

  const closeCopilot = useCallback(() => setIsOpen(false), []);
  const clearPendingPrompt = useCallback(() => {
    setPendingPrompt(null);
    setContextHint(null);
  }, []);

  return (
    <CopilotContext.Provider
      value={{
        isOpen,
        pendingPrompt,
        contextHint,
        openCopilot,
        closeCopilot,
        clearPendingPrompt,
      }}
    >
      {children}
    </CopilotContext.Provider>
  );
}

export function useCopilot() {
  return useContext(CopilotContext);
}
