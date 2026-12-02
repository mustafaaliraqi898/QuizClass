import { Fragment } from 'react';
import { parseMathSegments, renderLatexToHtml } from '../../utils/mathText';

export interface MathTextProps {
  text: string | null | undefined;
  className?: string;
  as?: 'span' | 'p' | 'div';
}

export function MathText({ text, className, as }: MathTextProps) {
  if (!text) return null;

  const segments = parseMathSegments(text);
  const hasMath = segments.some((seg) => seg.type !== 'text');

  const content = !hasMath ? (
    text
  ) : (
    <>
      {segments.map((segment, index) => {
        if (segment.type === 'text') {
          return <Fragment key={index}>{segment.content}</Fragment>;
        }

        const isDisplay = segment.type === 'display';
        const html = renderLatexToHtml(segment.content, isDisplay);

        return (
          <span
            key={index}
            dir="ltr"
            data-math-mode={isDisplay ? 'display' : 'inline'}
            className={isDisplay ? 'qc-math-block' : 'qc-math-inline'}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      })}
    </>
  );

  if (as === 'p') {
    return <p className={className}>{content}</p>;
  }
  if (as === 'div') {
    return <div className={className}>{content}</div>;
  }
  if (as === 'span' || className) {
    return <span className={className}>{content}</span>;
  }
  return <>{content}</>;
}
