import { createMdxPlugin } from 'fumadocs-mdx/bun';

// biome-ignore lint/correctness/noUndeclaredVariables: Bun is available in Bun runtime
await Bun.plugin(createMdxPlugin());
