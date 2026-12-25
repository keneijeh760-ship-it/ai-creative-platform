import type { ChatMessage } from './model';
import { estimateTextTokens } from './tokens';

const size = (message: ChatMessage): number =>
  estimateTextTokens(message.role === 'tool' ? message.results.map((result) => result.text).join('') : JSON.stringify(message.role === 'user' ? message.text : [message.text, message.toolCalls]));

/**
 * Shortens old tool results without another model call. The first message (the user's request) and the most recent turns
 * stay whole. It works in big steps, because every change to old messages throws away the vendor's prompt cache.
 */
export function compactHistory(
  messages: ChatMessage[],
  options: { maxTokens: number; targetTokens: number; keepRecent: number },
): { messages: ChatMessage[]; removedTokens: number } {
  const total = messages.reduce((sum, message) => sum + size(message), 0);
  if (total <= options.maxTokens) return { messages, removedTokens: 0 };
  let current = total;
  const lastEditable = messages.length - options.keepRecent;
  const next = messages.map((message, i): ChatMessage => {
    if (i === 0 || i >= lastEditable || current <= options.targetTokens || message.role !== 'tool') return message;
    const before = size(message);
    const short: ChatMessage = {
      role: 'tool',
      results: message.results.map((result) =>
        result.text.length <= 160 ? result : { ...result, text: `${result.text.slice(0, 100)} [shortened to save tokens, call the tool again if you need the rest]` },
      ),
    };
    current -= before - size(short);
    return short;
  });
  return { messages: next, removedTokens: total - current };
}
