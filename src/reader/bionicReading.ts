export interface BionicSegment {
  bold: string;
  rest: string;
}

const ENGLISH_TOKEN_RE = /([A-Za-z]{2,})|([^A-Za-z]+|[A-Za-z])/g;

/**
 * Split text into Bionic Reading segments: English words of length >= 2 get their
 * leading stem (~45%, min 1 char) bolded for faster visual fixation; CJK & punctuation stay plain.
 */
export function splitBionicSegments(text: string): BionicSegment[] {
  if (!text) return [];
  const out: BionicSegment[] = [];
  let match: RegExpExecArray | null = ENGLISH_TOKEN_RE.exec(text);
  while (match !== null) {
    const word = match[1];
    if (word) {
      const boldLen = word.length <= 3 ? 1 : Math.ceil(word.length * 0.45);
      out.push({
        bold: word.slice(0, boldLen),
        rest: word.slice(boldLen),
      });
    } else {
      const plain = match[2];
      const prev = out[out.length - 1];
      if (prev && prev.bold === '') {
        prev.rest += plain;
      } else {
        out.push({ bold: '', rest: plain });
      }
    }
    match = ENGLISH_TOKEN_RE.exec(text);
  }
  ENGLISH_TOKEN_RE.lastIndex = 0;
  return out;
}
