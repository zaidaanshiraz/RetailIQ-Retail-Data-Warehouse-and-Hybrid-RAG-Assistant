import { GoogleGenAI } from "@google/genai";

export type ProviderName = "gemini" | "groq" | "openrouter" | "ollama";

export type LlmCompletionResult = {
  text: string;
  provider: ProviderName;
  model: string;
  failoverTrace: string[];
};

export type ProviderAvailability = {
  gemini: boolean;
  groq: boolean;
  openrouter: boolean;
  ollama: boolean;
  activeChain: ProviderName[];
};

function isConfigured(val?: string): boolean {
  if (!val) return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("your_") || trimmed.includes("_here")) return false;
  return true;
}

export function getProviderAvailability(): ProviderAvailability {
  const gemini = isConfigured(process.env.GEMINI_API_KEY);
  const groq = isConfigured(process.env.GROQ_API_KEY);
  const openrouter = isConfigured(process.env.OPENROUTER_API_KEY) || isConfigured(process.env.OPENAI_API_KEY);
  const ollama = isConfigured(process.env.OLLAMA_BASE_URL);

  const activeChain: ProviderName[] = [];
  if (gemini) activeChain.push("gemini");
  if (groq) activeChain.push("groq");
  if (openrouter) activeChain.push("openrouter");
  if (ollama) activeChain.push("ollama");

  return { gemini, groq, openrouter, ollama, activeChain };
}

async function callGemini(prompt: string): Promise<{ text: string; model: string }> {
  const apiKey = process.env.GEMINI_API_KEY!.trim();
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  const ai = new GoogleGenAI({ apiKey });
  const resp = await ai.models.generateContent({
    model,
    contents: prompt,
  });
  const text = (resp.text ?? "").trim();
  if (!text) throw new Error("Empty response from Gemini");
  return { text, model };
}

async function callOpenAICompatible(
  endpoint: string,
  apiKey: string | null,
  model: string,
  prompt: string,
  extraHeaders?: Record<string, string>,
): Promise<{ text: string; model: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18000);

  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...(extraHeaders ?? {}),
    };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const resp = await fetch(endpoint, {
      method: "POST",
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0.1,
        messages: [
          {
            role: "system",
            content:
              "You are a precise retail data warehouse analytics assistant. Follow formatting instructions strictly.",
          },
          { role: "user", content: prompt },
        ],
      }),
    });

    if (!resp.ok) {
      const errBody = await resp.text().catch(() => "");
      throw new Error(`HTTP ${resp.status}: ${errBody.slice(0, 140)}`);
    }

    const data = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = (data.choices?.[0]?.message?.content ?? "").trim();
    if (!text) throw new Error("Empty chat completion response");
    return { text, model };
  } finally {
    clearTimeout(timer);
  }
}

async function callGroq(prompt: string): Promise<{ text: string; model: string }> {
  const apiKey = process.env.GROQ_API_KEY!.trim();
  const model = process.env.GROQ_MODEL?.trim() || "llama-3.3-70b-versatile";
  return callOpenAICompatible(
    "https://api.groq.com/openai/v1/chat/completions",
    apiKey,
    model,
    prompt,
  );
}

async function callOpenRouterOrOpenAI(prompt: string): Promise<{ text: string; model: string }> {
  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
  const openAiKey = process.env.OPENAI_API_KEY?.trim();

  if (isConfigured(openRouterKey)) {
    const model = process.env.OPENROUTER_MODEL?.trim() || "meta-llama/llama-3.3-70b-instruct:free";
    const endpoint =
      process.env.OPENROUTER_BASE_URL?.trim() || "https://openrouter.ai/api/v1/chat/completions";
    return callOpenAICompatible(endpoint, openRouterKey!, model, prompt, {
      "HTTP-Referer": "https://retailiq.local",
      "X-Title": "RetailIQ Hybrid RAG",
    });
  }

  const endpoint =
    process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1/chat/completions";
  const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";
  return callOpenAICompatible(endpoint, openAiKey!, model, prompt);
}

async function callOllama(prompt: string): Promise<{ text: string; model: string }> {
  const baseUrl = (process.env.OLLAMA_BASE_URL || "http://localhost:11434").replace(/\/$/, "");
  const model = process.env.OLLAMA_MODEL?.trim() || "llama3.2";
  return callOpenAICompatible(`${baseUrl}/v1/chat/completions`, null, model, prompt);
}

/**
 * Multi-Provider Fail-Safe LLM Router:
 *   1. Google Gemini (gemini-2.5-flash)
 *   2. Groq Cloud (llama-3.3-70b-versatile)
 *   3. OpenRouter / OpenAI-Compatible API (e.g. OpenCode / OpenRouter / OpenAI)
 *   4. Local Ollama (llama3.2 / qwen2.5)
 *
 * Automatically fails over on quota exhaustion (429), auth errors, timeouts,
 * or network outages, recording a transparent failoverTrace for UI/auditability.
 * Returns null only if every configured provider fails (triggering deterministic SQL+RRF fallback).
 */
export async function generateWithFailover(
  prompt: string,
): Promise<{ result: LlmCompletionResult | null; failoverTrace: string[] }> {
  const avail = getProviderAvailability();
  const trace: string[] = [];

  const runners: Array<{
    name: ProviderName;
    enabled: boolean;
    run: () => Promise<{ text: string; model: string }>;
  }> = [
    { name: "gemini", enabled: avail.gemini, run: () => callGemini(prompt) },
    { name: "groq", enabled: avail.groq, run: () => callGroq(prompt) },
    { name: "openrouter", enabled: avail.openrouter, run: () => callOpenRouterOrOpenAI(prompt) },
    { name: "ollama", enabled: avail.ollama, run: () => callOllama(prompt) },
  ];

  for (const provider of runners) {
    if (!provider.enabled) continue;

    try {
      const { text, model } = await provider.run();
      trace.push(`${provider.name}:${model} OK`);
      return {
        result: {
          text,
          provider: provider.name,
          model,
          failoverTrace: trace,
        },
        failoverTrace: trace,
      };
    } catch (err) {
      const reason = err instanceof Error ? err.message.slice(0, 90) : "unknown error";
      console.warn(`[LLM Failover] ${provider.name} failed (${reason}) -> trying next provider`);
      trace.push(`${provider.name} failed (${reason})`);
    }
  }

  if (trace.length === 0) {
    trace.push("no cloud/local LLM configured -> deterministic SQL + pgvector fallback");
  } else {
    trace.push("all LLM providers exhausted -> deterministic SQL + pgvector fallback");
  }

  return { result: null, failoverTrace: trace };
}
