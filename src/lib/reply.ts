// Model replies often carry markdown markers that this app does not render. Taking
// them out keeps stray * and # characters out of the chat and the voice call.
export function plainReply(text: string): string {
  return text
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/__([^_\n]+)__/g, '$1')
    .replace(/(^|\n)[ \t]*#{1,6}[ \t]+/g, '$1')
    .replace(/(^|\n)[ \t]*[*+-][ \t]+/g, '$1· ')
    .replace(/`{1,3}([^`\n]+)`{1,3}/g, '$1')
    .replace(/(^|[^\d\s*])\*(?!\s)([^*\n]*?[^\s*])\*(?![\d*])/g, '$1$2')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
