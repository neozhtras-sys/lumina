import type { ReactNode } from 'react';

function inlineMarkdown(value: string): ReactNode[] {
  return value.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean).map((part, i) => part.startsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : part.startsWith('`') ? <code key={i}>{part.slice(1, -1)}</code> : part);
}

export function MarkdownArticle({ content }: { content: string }) {
  const sections = content.split(/(```[\s\S]*?```)/g).filter(Boolean);
  return <div className="lesson-article">{sections.map((section, sectionIndex) => {
    if (section.startsWith('```')) {
      const code = section.slice(3, -3);
      const firstBreak = code.indexOf('\n');
      const language = firstBreak >= 0 ? code.slice(0, firstBreak).trim() : '';
      return <div className="lesson-code" key={sectionIndex}><div>{language || 'Пример'}</div><pre><code>{firstBreak >= 0 ? code.slice(firstBreak + 1) : code}</code></pre></div>;
    }
    const lines = section.split('\n');
    const nodes: ReactNode[] = [];
    let index = 0;
    const isSpecial = (line: string) => /^(#{1,3} |[-*] |\d+\. |> |!\[)/.test(line);
    while (index < lines.length) {
      const text = lines[index].trim();
      const key = `${sectionIndex}-${index}`;
      if (!text) { index++; continue; }
      const heading = text.match(/^(#{1,3})\s+(.+)$/);
      if (heading) {
        nodes.push(heading[1].length === 3 ? <h3 key={key}>{inlineMarkdown(heading[2])}</h3> : <h2 key={key}>{inlineMarkdown(heading[2])}</h2>);
        index++;
        continue;
      }
      if (/^> /.test(text)) {
        const quote: string[] = [];
        while (index < lines.length && /^> ?/.test(lines[index].trim())) quote.push(lines[index++].trim().replace(/^> ?/, ''));
        nodes.push(<blockquote key={key}>{inlineMarkdown(quote.join('\n'))}</blockquote>);
        continue;
      }
      if (/^[-*] /.test(text) || /^\d+\. /.test(text)) {
        const ordered = /^\d+\. /.test(text);
        const pattern = ordered ? /^\d+\. / : /^[-*] /;
        const items: ReactNode[] = [];
        while (index < lines.length && pattern.test(lines[index].trim())) {
          items.push(<li key={index}>{inlineMarkdown(lines[index++].trim().replace(pattern, ''))}</li>);
        }
        nodes.push(ordered ? <ol key={key}>{items}</ol> : <ul key={key}>{items}</ul>);
        continue;
      }
      const image = text.match(/^!\[([^\]]*)\]\((https?:\/\/[^\s)]+|\/(?!\/)[^\s)]+)\)$/);
      if (image) {
        nodes.push(<figure key={key}><img src={image[2]} alt={image[1]} loading="lazy" /><figcaption>{image[1]}</figcaption></figure>);
        index++;
        continue;
      }
      const paragraph = [text];
      index++;
      while (index < lines.length && lines[index].trim() && !isSpecial(lines[index].trim())) paragraph.push(lines[index++]);
      nodes.push(<p key={key}>{inlineMarkdown(paragraph.join('\n'))}</p>);
    }
    return nodes;
  })}</div>;
}
