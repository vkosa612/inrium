/** Текст без розмітки Markdown: для карток і описів сторінок, де форматування не показуємо. */
export function markdownToText(markdown: string): string {
  return markdown
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/^\s*([-*_])(\s*\1){2,}\s*$/gm, '')
    .replace(/(\*\*|__|~~|`+)(.+?)\1/g, '$2')
    .replace(/(^|[^\p{L}\p{N}*_])([*_])(?=\S)(.+?)\2(?![\p{L}\p{N}])/gu, '$1$3')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Markdown склеює рядки, розділені одним переносом; тексти, написані до появи розмітки, на переноси розраховували. */
export function keepLineBreaks(markdown: string): string {
  return markdown.replace(/([^\s])[ \t]*\n(?=[^\n])/g, '$1  \n');
}
