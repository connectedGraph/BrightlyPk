'use client';

import React, { useMemo } from 'react';
import { renderLatexToHtml } from '@/lib/math-latex';

interface MathViewProps {
  content: string;
  className?: string;
}

export const MathView: React.FC<MathViewProps> = ({ content, className = '' }) => {
  const html = useMemo(() => renderLatexToHtml(content), [content]);

  return (
    <div
      className={`leading-relaxed text-slate-800 break-words ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};
