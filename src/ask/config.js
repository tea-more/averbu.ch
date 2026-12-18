// Keep the base model, LoRA adapter and guide label order compatible.

// Qwen3 0.6B at four bits per weight, in the GGUF format that llama.cpp and Ollama
// read. The address names one commit, so a copy saved in a visitor's browser
// never goes stale.
export const model = {
  name: 'Qwen3 0.6B',
  url: 'https://huggingface.co/unsloth/Qwen3-0.6B-GGUF/resolve/50968a4468ef4233ed78cd7c3de230dd1d61a56b/Qwen3-0.6B-Q4_K_M.gguf',
  megabytes: 397,
};

// One short menu and a single question, never the whole transcript. Limit
// both the context and the temporary prompt-processing buffers on iOS.
export const context = (lean, ios) => ({
  n_ctx: ios ? 1024 : lean ? 2048 : 4096,
  ...(ios && { n_batch: 128, n_ubatch: 64, n_threads: 1 }),
  n_parallel: 1,
  default_template_kwargs: { enable_thinking: false },
});
