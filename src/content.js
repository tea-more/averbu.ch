export const name = "Timor Averbuch"

export const contacts = [
  ['LinkedIn', 'https://www.linkedin.com/in/timorea2/'],
  ['GitHub', 'https://github.com/tea-more'],
  ['X', 'https://x.com/timorchik'],
  ['Email', 'mailto:unstuffed_lucrative151@simplelogin.com']
];

// List the newest project first. Use null for an unavailable resource.
// `about` is a short project summary.
export const projects = [
  {
    id: 'popcorn',
    date: '2026-08-11',
    title: 'Popcorn: Democratized Fast Kernel Dispatching',
    about: 'A development and dispatch library for high-performance machine learning kernels.',
    post: 'https://blog.tilderesearch.com/blog/popcorn',
    site: 'https://tilde-research.github.io/popcorn/',
    code: 'https://github.com/tilde-research/popcorn',
  },
  {
    id: 'wall-attn',
    date: '2026-06-02',
    title: 'Wall Attention: Length Generalization With Diagonal Gates',
    about: 'An attention mechanism with diagonal gates, built for length generalization. Its code is part of the flash-linear-attention library.',
    post: 'https://blog.tilderesearch.com/blog/wall-attn',
    site: null,
    code: 'https://github.com/fla-org/flash-linear-attention/tree/main/fla/ops/wall_attn',
  },
  {
    id: 'nitrobrew',
    date: '2026-04-28',
    title: 'Nitrobrew: Fast, Lossless Distillation for Free',
    about: 'Knowledge distillation with a fused KL divergence computed from hidden states.',
    post: 'https://blog.tilderesearch.com/blog/nitrobrew',
    site: null,
    code: 'https://github.com/tilde-research/nitrobrew-release',
  },
  {
    id: 'momoe',
    date: '2025-07-25',
    title: 'MoMoE: Memory-optimized Mixture of Experts',
    about: 'A memory-optimized Mixture of Experts.',
    post: 'https://blog.tilderesearch.com/blog/momoe',
    site: null,
    code: 'https://github.com/tilde-research/momoe-release',
  },
  {
    id: 'sparse-attn',
    date: '2025-06-25',
    title: 'Sparsity is Cool',
    about: 'An efficient implementation of the Native Sparse Attention (NSA) kernel.',
    post: 'https://blog.tilderesearch.com/blog/sparse-attn',
    site: null,
    code: 'https://github.com/tilde-research/nsa-release',
  },
].map(item => {
  const [short] = item.title.split(': ')
  return { ...item, short, href: item.site ?? item.post }
})

export function formatDate(iso) {
  const [year, month, day] = iso.split('-')
  return `${month}.${day}.${year}`
}
