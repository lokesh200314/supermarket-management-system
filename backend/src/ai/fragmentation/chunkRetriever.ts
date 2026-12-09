import { AiKnowledgeFragment } from '../types.ts';
import { STORE_KNOWLEDGE_FRAGMENTS } from './storeFragments.ts';

/**
 * Retrieve only the top-K relevant knowledge fragments matching the user's prompt.
 */
export function retrieveRelevantFragments(
  query: string,
  topK = 2
): AiKnowledgeFragment[] {
  const q = query.trim().toLowerCase();
  if (!q) return STORE_KNOWLEDGE_FRAGMENTS.slice(0, 1);

  const scored = STORE_KNOWLEDGE_FRAGMENTS.map((frag) => {
    const score = frag.keywords.reduce(
      (acc, kw) => (q.includes(kw) ? acc + 1 : acc),
      0
    );
    return { frag, score };
  })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    // Default core inventory rule fragment when query is broad
    return [STORE_KNOWLEDGE_FRAGMENTS[0]];
  }

  return scored.slice(0, topK).map((entry) => entry.frag);
}

/**
 * Split large DB result lists into a compact, bounded fragment for the LLM context.
 */
export function fragmentRows<T>(items: T[], limit = 15) {
  return {
    items: items.slice(0, limit),
    totalMatched: items.length,
    truncated: items.length > limit,
  };
}
