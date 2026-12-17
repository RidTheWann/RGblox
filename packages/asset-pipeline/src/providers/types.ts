// Provider seams. Business logic depends only on these types; concrete adapters (Claude, OpenAI, Gemini, Flux,
// gpt-image-1, Imagen, background removal) implement them in Module 5.

export type LLMCompletionRequest = {
  system: string;
  user: string;
  maxOutputTokens: number;
  temperature: number;
  signal: AbortSignal;
};

export type LLMAdapter = {
  /** Provider and model, recorded with the job, e.g. "anthropic:claude-haiku-5-5". */
  readonly id: string;
  /** Returns the model's text output. Throws on transport, quota or provider errors. */
  complete(req: LLMCompletionRequest): Promise<string>;
};
