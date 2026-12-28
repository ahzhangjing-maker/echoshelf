/** Shared character budget for AI Companion (伴读) prompts. */
export const COMPANION_PROMPT_MAX_CHARS = 8000;

/**
 * Clamp a Companion user prompt to a bounded character budget and append an
 * explicit notice when truncation happened. Used uniformly by Q&A, chapter /
 * book summaries, character analysis, takeaways and note-digest prompts so
 * oversized books can never blow past the model context window silently.
 */
export function clampCompanionPrompt(
  text: string,
  maxChars = COMPANION_PROMPT_MAX_CHARS
): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}\n\n（提示：输入内容超过 ${maxChars} 字符上限，已自动截断。）`;
}
