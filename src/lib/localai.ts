import { useSyncExternalStore } from 'react';
import type { MLCEngineInterface } from '@mlc-ai/web-llm';

/**
 * Local, on-device inference for the terminal and the Code app.
 *
 * The model runs fully in the browser through WebGPU (WebLLM); nothing is sent
 * to a server. Weights are downloaded once and cached by the browser, so the
 * first start of a model is the slow one (3–6 GB).
 */

export type AiModelKey = 'qwen3-4b' | 'qwen3-8b' | 'qwen2.5-coder-7b';

export interface AiModelInfo {
  key: AiModelKey;
  label: string;
  modelId: string;
  size: string;
  note: string;
  /** Tuned for code work; the Code app preselects it. */
  code: boolean;
  thinking: boolean;
}

export const AI_MODELS: AiModelInfo[] = [
  {
    key: 'qwen3-4b',
    label: 'Qwen3 4B',
    modelId: 'Qwen3-4B-q4f16_1-MLC',
    size: '3.4 GB',
    note: 'Fastest start, fits smaller GPUs.',
    code: false,
    thinking: true,
  },
  {
    key: 'qwen3-8b',
    label: 'Qwen3 8B',
    modelId: 'Qwen3-8B-q4f16_1-MLC',
    size: '5.6 GB',
    note: 'Best general answers and reasoning.',
    code: false,
    thinking: true,
  },
  {
    key: 'qwen2.5-coder-7b',
    label: 'Qwen2.5 Coder 7B',
    modelId: 'Qwen2.5-Coder-7B-Instruct-q4f16_1-MLC',
    size: '5.0 GB',
    note: 'Best for reading and writing code.',
    code: true,
    thinking: false,
  },
];

export const aiModel = (key: AiModelKey) =>
  AI_MODELS.find((model) => model.key === key) ?? AI_MODELS[0];

export type AiPhase = 'idle' | 'loading' | 'ready' | 'working' | 'error';

export interface AiState {
  modelKey: AiModelKey;
  phase: AiPhase;
  /** Download progress 0…1 while the weights load. */
  progress: number;
  status: string;
  error: string | null;
  /** Last generation could be interrupted. */
  streaming: boolean;
}

export interface AiMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

const PREF_KEY = 'yuga:ai-model';

function readSavedModel(): AiModelKey {
  try {
    const raw = localStorage.getItem(PREF_KEY);
    if (raw && AI_MODELS.some((model) => model.key === raw)) return raw as AiModelKey;
  } catch {
    /* storage may be blocked */
  }
  return 'qwen2.5-coder-7b';
}

let state: AiState = {
  modelKey: readSavedModel(),
  phase: 'idle',
  progress: 0,
  status: 'Model not loaded',
  error: null,
  streaming: false,
};

const listeners = new Set<() => void>();

function update(patch: Partial<AiState>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

export function getAiState() {
  return state;
}

export function subscribeAi(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** React binding for the shared engine state. */
export const useAiState = () => useSyncExternalStore(subscribeAi, getAiState, getAiState);

export const webGpuAvailable = () =>
  typeof navigator !== 'undefined' && Boolean((navigator as Navigator & { gpu?: unknown }).gpu);

export function selectAiModel(key: AiModelKey, reload = true) {
  if (key === state.modelKey) return;
  try {
    localStorage.setItem(PREF_KEY, key);
  } catch {
    /* ignore */
  }
  update({
    modelKey: key,
    phase: engine ? 'idle' : 'idle',
    progress: 0,
    status: 'Model not loaded',
    error: null,
  });
  loadedModelId = null;
  if (reload) void loadAiModel();
}

let engine: MLCEngineInterface | null = null;
let worker: Worker | null = null;
let loadedModelId: string | null = null;
let loading: Promise<MLCEngineInterface> | null = null;
let progressSink: ((message: AiState) => void) | null = null;

export const isAiLoaded = (key: AiModelKey = state.modelKey) =>
  Boolean(engine) && loadedModelId === aiModel(key).modelId;

/** Create (or reuse) the engine and load the selected model. */
export async function loadAiModel(key: AiModelKey = state.modelKey): Promise<MLCEngineInterface> {
  if (key !== state.modelKey) selectAiModel(key, false);
  if (!webGpuAvailable()) {
    const message =
      'WebGPU is not available in this browser. Use a recent Chrome or Edge to run the local model.';
    update({ phase: 'error', error: message, status: 'WebGPU unavailable' });
    throw new Error(message);
  }
  const info = aiModel(key);
  if (engine && loadedModelId === info.modelId) return engine;
  if (loading) return loading;

  update({
    phase: 'loading',
    progress: 0,
    error: null,
    streaming: false,
    status: `Preparing ${info.label} (${info.size})`,
  });

  loading = (async () => {
    const webllm = await import('@mlc-ai/web-llm');
    const initProgressCallback = (report: { progress?: number; text?: string }) => {
      const progress =
        typeof report.progress === 'number'
          ? Math.max(0, Math.min(1, report.progress))
          : state.progress;
      const text = report.text ?? `Loading ${info.label}`;
      update({ phase: 'loading', progress, status: text });
      progressSink?.(getAiState());
    };
    try {
      if (!engine) {
        /* A worker keeps inference off the UI thread. */
        if (!worker) {
          worker = new Worker(new URL('./aiWorker.ts', import.meta.url), { type: 'module' });
        }
        engine = new webllm.WebWorkerMLCEngine(worker, { initProgressCallback });
      }
      await engine.reload(info.modelId);
      loadedModelId = info.modelId;
      update({ phase: 'ready', progress: 1, status: `${info.label} ready`, error: null });
      progressSink?.(getAiState());
      return engine;
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      update({ phase: 'error', error: message, status: 'Could not load the model' });
      progressSink?.(getAiState());
      throw cause;
    } finally {
      loading = null;
      progressSink = null;
    }
  })();

  return loading;
}

/** True when the weights are already in the browser cache. */
export async function isModelCached(key: AiModelKey = state.modelKey): Promise<boolean> {
  try {
    const webllm = await import('@mlc-ai/web-llm');
    return await webllm.hasModelInCache(aiModel(key).modelId);
  } catch {
    return false;
  }
}

/** Copy of the state while a model loads, for non-React callers. */
export function onAiLoadProgress(sink: ((next: AiState) => void) | null) {
  progressSink = sink;
}

export interface StreamOptions {
  onToken?: (text: string) => void;
  signal?: AbortSignal;
  /** Override the saved model. */
  modelKey?: AiModelKey;
  temperature?: number;
  maxTokens?: number;
}

/**
 * Stream a chat answer and return the full text. The conversation is passed
 * in by the caller so the terminal and the Code app keep their own histories.
 */
export async function streamAi(
  messages: AiMessage[],
  options: StreamOptions = {},
): Promise<string> {
  const key = options.modelKey ?? state.modelKey;
  const info = aiModel(key);
  const active = await loadAiModel(key);
  if (!engine) return '';
  update({ phase: 'working', streaming: true, error: null });

  const tuned = messages;

  let full = '';
  try {
    const stream = await active.chat.completions.create({
      messages: tuned,
      stream: true,
      temperature: options.temperature ?? 0.6,
      max_tokens: options.maxTokens ?? 1024,
      /* Qwen3 thinks before every answer, which eats the token budget and
         produces long drafts about details nobody asked for. The chat does
         not want that reasoning, so turn it off at the template level. */
      ...(info.thinking ? { extra_body: { enable_thinking: false } } : {}),
    });
    for await (const chunk of stream) {
      if (options.signal?.aborted) break;
      const piece = chunk.choices[0]?.delta?.content ?? '';
      if (!piece) continue;
      full += piece;
      options.onToken?.(piece);
    }
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    update({ phase: engine ? 'ready' : 'error', streaming: false, error: message });
    throw cause;
  } finally {
    if (options.signal?.aborted && engine) {
      try {
        engine.interruptGenerate();
      } catch {
        /* generation may already be done */
      }
    }
    update({ phase: engine ? 'ready' : 'error', streaming: false });
  }
  return full;
}

export function stopAi() {
  if (engine) {
    try {
      engine.interruptGenerate();
    } catch {
      /* nothing to interrupt */
    }
  }
  update({ streaming: false, phase: engine ? 'ready' : state.phase });
}

/** Drop the loaded weights from GPU memory. */
export async function unloadAi() {
  if (!engine) return;
  try {
    await engine.unload();
  } catch {
    /* ignore */
  }
  engine = null;
  loadedModelId = null;
  worker?.terminate();
  worker = null;
  update({ phase: 'idle', progress: 0, status: 'Model not loaded', streaming: false });
}
