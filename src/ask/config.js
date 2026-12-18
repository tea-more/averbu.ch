// Keep the base model, LoRA adapter and guide label order compatible.

// Qwen3 0.6B at four bits per weight, in the GGUF format that llama.cpp and Ollama
// read. The address names one commit, so a copy saved in a visitor's browser
// never goes stale.
export const model = {
  name: 'Qwen3 0.6B',
  // What the model calls itself, and the label beside its answers.
  voice: 'Qwen',
  url: 'https://huggingface.co/unsloth/Qwen3-0.6B-GGUF/resolve/50968a4468ef4233ed78cd7c3de230dd1d61a56b/Qwen3-0.6B-Q4_K_M.gguf',
  megabytes: 397,
};

// Room for the topic menu and the question, in tokens. Each token of room costs
// this model about 110 KB of memory, so phones and small laptops get half.
// Qwen3 reasons out loud before answering unless told not to.
export const context = lean => ({
  n_ctx: lean ? 2048 : 4096,
  n_parallel: 1,
  default_template_kwargs: { enable_thinking: false },
});
