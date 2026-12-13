import { WebWorkerMLCEngineHandler } from '@mlc-ai/web-llm';

/**
 * Runs the local model off the main thread so typing, scrolling and the
 * editor stay responsive while tokens are generated.
 */
const handler = new WebWorkerMLCEngineHandler();

self.onmessage = (event: MessageEvent) => {
  handler.onmessage(event);
};
