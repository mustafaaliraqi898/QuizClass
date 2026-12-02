import katex from 'katex';

export interface MathSegment {
  type: 'text' | 'inline' | 'display';
  content: string;
}

const SINGLE_DOLLAR_RE = /(?<!\\)\$(?!\$)([^\n$]+?)(?<!\\)\$(?!\$)/;

/**
 * يتحقق ما إذا كان النص بين علامتي $ منفردتين يبدو كمعادلة رياضية وليس مجرد مبلغ مالي مثل ($50 و $100).
 */
function looksLikeInlineDollarMath(expr: string, fullText: string, matchStart: number, matchLen: number): boolean {
  const trimmed = expr.trim();
  if (!trimmed) return false;

  // لا يبدأ الفاصل الافتتاحي مباشرة بعد رقم (مثل 50$ وربما $60)
  const charBeforeOpen = matchStart > 0 ? fullText[matchStart - 1] : '';
  if (/\d/.test(charBeforeOpen)) {
    return false;
  }

  // لا ينتهي الفاصل الإغلاقي مباشرة قبل رقم (مثل $60)
  const closeIdx = matchStart + matchLen;
  const charAfterClose = closeIdx < fullText.length ? fullText[closeIdx] : '';
  if (/\d/.test(charAfterClose)) {
    return false;
  }

  const hasMathOperatorOrLatex = /[\\^_{}=+\-*/<>|()[\]√∑∫πθαβγ]/.test(trimmed);

  // استبعاد النصوص العادية التي تحتوي على أحرف عربية دون أوامر أو عمليات رياضية
  const hasArabicWithoutLatex = /[\u0600-\u06FF]/.test(trimmed) && !hasMathOperatorOrLatex;
  if (hasArabicWithoutLatex) {
    return false;
  }

  // استبعاد المبالغ الرقمية البسيطة مثل $50$
  if (/^\d[\d.,\s]*$/.test(trimmed)) {
    return false;
  }

  const startsWithDigit = /^\d/.test(trimmed);
  if (startsWithDigit && !hasMathOperatorOrLatex) {
    return false;
  }

  return true;
}

/**
 * يقسم النص المختلط (عربي/إنجليزي + LaTeX) إلى مقاطع نصية ومقاطع رياضية (داخل السطر أو مستقلة).
 * يدعم:
 * - $$ ... $$ (معادلة مستقلة Display Math)
 * - \[ ... \] (معادلة مستقلة Display Math)
 * - \( ... \) (معادلة داخل السطر Inline Math)
 * - $ ... $   (معادلة داخل السطر Inline Math عند تحقق صيغتها)
 */
export function parseMathSegments(input: string): MathSegment[] {
  if (!input) return [];

  const segments: MathSegment[] = [];
  let cursor = 0;
  let plainBuffer = '';

  const flushPlain = () => {
    if (plainBuffer.length > 0) {
      segments.push({ type: 'text', content: plainBuffer });
      plainBuffer = '';
    }
  };

  while (cursor < input.length) {
    // تجاهل المحارف المهربة بـ backslash قبل $ حتى تبقى كنص عادي
    if (input[cursor] === '\\' && input[cursor + 1] === '$') {
      plainBuffer += '$';
      cursor += 2;
      continue;
    }

    // 1. Display Math: $$ ... $$
    if (input.startsWith('$$', cursor)) {
      const closeIdx = findClosingDelimiter(input, cursor + 2, '$$');
      if (closeIdx !== -1) {
        const inner = input.slice(cursor + 2, closeIdx).trim();
        if (inner.length > 0) {
          flushPlain();
          segments.push({ type: 'display', content: inner });
          cursor = closeIdx + 2;
          continue;
        }
      }
    }

    // 2. Display Math: \[ ... \]
    if (input.startsWith('\\[', cursor)) {
      const closeIdx = findClosingDelimiter(input, cursor + 2, '\\]');
      if (closeIdx !== -1) {
        const inner = input.slice(cursor + 2, closeIdx).trim();
        if (inner.length > 0) {
          flushPlain();
          segments.push({ type: 'display', content: inner });
          cursor = closeIdx + 2;
          continue;
        }
      }
    }

    // 3. Inline Math: \( ... \)
    if (input.startsWith('\\(', cursor)) {
      const closeIdx = findClosingDelimiter(input, cursor + 2, '\\)');
      if (closeIdx !== -1) {
        const inner = input.slice(cursor + 2, closeIdx).trim();
        if (inner.length > 0) {
          flushPlain();
          segments.push({ type: 'inline', content: inner });
          cursor = closeIdx + 2;
          continue;
        }
      }
    }

    // 4. Inline Math: $ ... $
    if (input[cursor] === '$' && input[cursor + 1] !== '$') {
      const remaining = input.slice(cursor);
      const match = SINGLE_DOLLAR_RE.exec(remaining);
      if (
        match &&
        match.index === 0 &&
        looksLikeInlineDollarMath(match[1], input, cursor, match[0].length)
      ) {
        const inner = match[1].trim();
        if (inner.length > 0) {
          flushPlain();
          segments.push({ type: 'inline', content: inner });
          cursor += match[0].length;
          continue;
        }
      }
    }

    plainBuffer += input[cursor];
    cursor += 1;
  }

  flushPlain();
  return segments;
}

function findClosingDelimiter(text: string, fromIndex: number, delimiter: string): number {
  let idx = fromIndex;
  while (idx < text.length) {
    const found = text.indexOf(delimiter, idx);
    if (found === -1) return -1;

    // التأكد من عدم هروب الفاصل نفسه عند التعامل مع $$
    if (delimiter === '$$' && found > 0 && text[found - 1] === '\\') {
      idx = found + 1;
      continue;
    }

    return found;
  }
  return -1;
}

export function hasMathDelimiters(input: string | null | undefined): boolean {
  if (!input) return false;
  return parseMathSegments(input).some((seg) => seg.type !== 'text');
}

export function renderLatexToHtml(latex: string, displayMode: boolean): string {
  return katex.renderToString(latex, {
    displayMode,
    throwOnError: false,
    strict: false,
    trust: false,
    output: 'htmlAndMathml',
  });
}
