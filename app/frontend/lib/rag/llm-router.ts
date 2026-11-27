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

let cachedGroqModel: string | null = null;

function cleanEnvValue(val?: string): string {
  if (!val) return "";
  let s = val.trim();
  if (
    (s.startsWith('"') && s.endsWith('"')) ||
    (s.startsWith("'") && s.endsWith("'"))
  ) {
    s = s.slice(1, -1).trim();
  }
  return s;
}

function isConfigured(val?: string): boolean {
  const trimmed = cleanEnvValue(val);
  if (!trimmed) return false;
  if (trimmed.startsWith("your_") || trimmed.includes("_here")) return false;
  return true;
}

function summarizeProviderError(provider: ProviderName, err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? "unknown error");
  const lower = raw.toLowerCase();

  if (lower.includes("api key not valid") || lower.includes("invalid api key") || lower.includes("http 401")) {
    return `${provider} auth error (verify ${provider.toUpperCase()}_API_KEY)`;
  }
  if (lower.includes("429") || lower.includes("quota") || lower.includes("rate limit") || lower.includes("resource_exhausted")) {
    return `${provider} rate/quota limit -> failing over`;
  }
  if (lower.includes("does not exist") || lower.includes("model_not_found") || lower.includes("http 404")) {
    return `${provider} model unavailable -> failing over`;
  }
  if (lower.includes("abort") || lower.includes("timeout")) {
    return `${provider} timed out -> failing over`;
  }

  // Try extracting nested JSON message cleanly
  try {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]) as { error?: { message?: string } };
      if (parsed.error?.message) {
        return `${provider} failed (${parsed.error.message.slice(0, 75)})`;
      }
    }
  } catch {
    // ignore JSON parse failure
  }

  return `${provider} failed (${raw.slice(0, 75)})`;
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
  const apiKey = cleanEnvValue(process.env.GEMINI_API_KEY);
  const configured = cleanEnvValue(process.env.GEMINI_MODEL);
  const candidates = Array.from(
    new Set([configured, "gemini-2.5-flash", "gemini-2.0-flash", "gemini-2.5-flash-lite"].filter(Boolean)),
  );
  const ai = new GoogleGenAI({ apiKey });

  let lastErr: unknown = null;
  for (const model of candidates) {
    try {
      const resp = await ai.models.generateContent({
        model,
        contents: prompt,
      });
      const text = (resp.text ?? "").trim();
      if (!text) throw new Error("Empty response from Gemini");
      return { text, model };
    } catch (err) {
      lastErr = err;
      const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
      // Do not retry other models if the API key itself is invalid or quota is globally exhausted
      if (msg.includes("api key not valid") || msg.includes("permission_denied") || msg.includes("401")) {
        throw err;
      }
    }
  }
  throw lastErr ?? new Error("Gemini request failed");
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
      throw new Error(`HTTP ${resp.status}: ${errBody.slice(0, 180)}`);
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

async function discoverGroqChatModel(apiKey: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const resp = await fetch("https://api.groq.com/openai/v1/models", {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: controller.signal,
    });
    if (!resp.ok) return null;
    const payload = (await resp.json()) as { data?: Array<{ id?: string; active?: boolean }> };
    const ids = (payload.data ?? [])
      .filter((m) => m.id && m.active !== false)
      .map((m) => m.id as string)
      .filter((id) => {
        const l = id.toLowerCase();
        return (
          !l.includes("whisper") &&
          !l.includes("tts") &&
          !l.includes("guard") &&
          !l.includes("embed") &&
          !l.includes("distil-whisper") &&
          !l.includes("playai") &&
          !l.includes("orpheus") &&
          !l.includes("safeguard")
        );
      });

    if (ids.length === 0) return null;

    const preferencePatterns = [
      "llama-3.3-70b",
      "llama-4-maverick",
      "llama-4-scout",
      "openai/gpt-oss-120b",
      "qwen/qwen3-32b",
      "llama-3.1-8b-instant",
      "openai/gpt-oss-20b",
      "llama",
      "qwen",
      "gemma",
    ];
    for (const pat of preferencePatterns) {
      const hit = ids.find((id) => id.toLowerCase().includes(pat));
      if (hit) return hit;
    }
    return ids[0];
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function callGroq(prompt: string): Promise<{ text: string; model: string }> {
  const apiKey = cleanEnvValue(process.env.GROQ_API_KEY);
  const configured = cleanEnvValue(process.env.GROQ_MODEL);
  const candidates = Array.from(
    new Set(
      [
        cachedGroqModel,
        configured,
        "llama-3.3-70b-versatile",
        "llama-3.1-8b-instant",
        "meta-llama/llama-4-scout-17b-16e-instruct",
        "openai/gpt-oss-120b",
        "qwen/qwen3-32b",
      ].filter(Boolean) as string[],
    ),
  );

  let lastErr: unknown = null;
  let sawModelNotFound = false;

  for (const model of candidates) {
    try {
      const res = await callOpenAICompatible(
        "https://api.groq.com/openai/v1/chat/completions",
        apiKey,
        model,
        prompt,
      );
      cachedGroqModel = model;
      return res;
    } catch (err) {
      lastErr = err;
      const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
      if (msg.includes("http 401") || msg.includes("invalid api key")) {
        throw err;
      }
      if (msg.includes("http 404") || msg.includes("does not exist") || msg.includes("model_not_found")) {
        sawModelNotFound = true;
        if (cachedGroqModel === model) cachedGroqModel = null;
        continue;
      }
      // For rate limits / transient errors, try next candidate once or bubble up
      if (msg.includes("http 429")) {
        continue;
      }
      throw err;
    }
  }

  // Self-heal: dynamically query Groq /models to pick an active chat model on this account
  if (sawModelNotFound) {
    const discovered = await discoverGroqChatModel(apiKey);
    if (discovered && !candidates.includes(discovered)) {
      const res = await callOpenAICompatible(
        "https://api.groq.com/openai/v1/chat/completions",
        apiKey,
        discovered,
        prompt,
      );
      cachedGroqModel = discovered;
      return res;
    }
  }

  throw lastErr ?? new Error("Groq request failed");
}

async function callOpenRouterOrOpenAI(prompt: string): Promise<{ text: string; model: string }> {
  const openRouterKey = cleanEnvValue(process.env.OPENROUTER_API_KEY);
  const openAiKey = cleanEnvValue(process.env.OPENAI_API_KEY);

  if (isConfigured(openRouterKey)) {
    const model = cleanEnvValue(process.env.OPENROUTER_MODEL) || "meta-llama/llama-3.3-70b-instruct:free";
    const endpoint =
      cleanEnvValue(process.env.OPENROUTER_BASE_URL) || "https://openrouter.ai/api/v1/chat/completions";
    return callOpenAICompatible(endpoint, openRouterKey, model, prompt, {
      "HTTP-Referer": "https://retailiq.local",
      "X-Title": "RetailIQ Hybrid RAG",
    });
  }

  const endpoint =
    cleanEnvValue(process.env.OPENAI_BASE_URL) || "https://api.openai.com/v1/chat/completions";
  const model = cleanEnvValue(process.env.OPENAI_MODEL) || "gpt-4o-mini";
  return callOpenAICompatible(endpoint, openAiKey, model, prompt);
}

async function callOllama(prompt: string): Promise<{ text: string; model: string }> {
  const baseUrl = (cleanEnvValue(process.env.OLLAMA_BASE_URL) || "http://localhost:11434").replace(/\/$/, "");
  const model = cleanEnvValue(process.env.OLLAMA_MODEL) || "llama3.2";
  return callOpenAICompatible(`${baseUrl}/v1/chat/completions`, null, model, prompt);
}

/**
 * Multi-Provider Fail-Safe LLM Router:
 *   1. Google Gemini (gemini-2.5-flash -> 2.0-flash -> 2.5-flash-lite)
 *   2. Groq Cloud (auto-fallback + dynamic /models discovery on 404)
 *   3. OpenRouter / OpenAI-Compatible API
 *   4. Local Ollama (llama3.2 / qwen2.5)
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
      const summary = summarizeProviderError(provider.name, err);
      console.warn(`[LLM Failover] ${summary}`);
      trace.push(summary);
    }
  }

  if (trace.length === 0) {
    trace.push("No cloud/local LLM configured -> deterministic SQL + pgvector engine");
  } else {
    trace.push("All cloud LLMs unavailable -> deterministic SQL + pgvector engine");
  }

  return { result: null, failoverTrace: trace };
}
