/** Neither embedded font has emoji, so they would print as empty boxes. */
export const pdfSafe = (s: string) => s.replace(/ ?(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F)(?:[\u200D\uFE0F]|\p{Emoji_Modifier}|\p{Extended_Pictographic})*/gu, "");
