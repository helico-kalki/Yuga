import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useI18n } from '../lib/i18n';

interface Segment {
  kind: 'text' | 'think' | 'tag';
  text: string;
  name?: string;
  /** A think block whose closing tag has not arrived yet. */
  open?: boolean;
}

const PAIRED = /<([a-zA-Z][\w:-]*)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/g;
const OPEN_THINK = /<(think|thinking)(?:\s[^>]*)?>([\s\S]*)$/i;

/**
 * Local models wrap their reasoning in `<think>` tags. This turns those tags
 * into a styled block instead of leaking the markup, and does the same for any
 * other `<tag>…</tag>` section the model may emit.
 */
export function parseModelText(text: string): Segment[] {
  const segments: Segment[] = [];
  let last = 0;
  PAIRED.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = PAIRED.exec(text))) {
    const start = match.index;
    if (start > last) segments.push({ kind: 'text', text: text.slice(last, start) });
    const name = match[1].toLowerCase();
    segments.push({
      kind: name === 'think' || name === 'thinking' ? 'think' : 'tag',
      name,
      text: match[2],
    });
    last = start + match[0].length;
  }
  let rest = text.slice(last);
  /* While the model is still thinking, the closing tag has not been sent yet. */
  const open = rest.match(OPEN_THINK);
  if (open && open.index !== undefined) {
    if (open.index > 0) segments.push({ kind: 'text', text: rest.slice(0, open.index) });
    segments.push({ kind: 'think', name: open[1].toLowerCase(), text: open[2], open: true });
    rest = '';
  }
  if (rest) segments.push({ kind: 'text', text: rest });
  return segments;
}

function ThinkBlock({ text, open }: { text: string; open: boolean }) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const body = text.trim();
  const long = body.length > 220 || body.split('\n').length > 4;
  const collapsed = long && !expanded && !open;
  return (
    <div className={`ai-think ${open ? 'open' : 'done'}`}>
      <div className="ai-think-head">
        <span className="ai-think-label">{open ? t('ai.thinking') : t('ai.thought')}</span>
        {open && (
          <span className="ai-think-dots" aria-hidden>
            <i />
            <i />
            <i />
          </span>
        )}
        {long && !open && (
          <button
            className="ai-think-more"
            onClick={() => setExpanded((value) => !value)}
            title={expanded ? t('ai.showLess') : t('ai.showMore')}
          >
            {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
        )}
      </div>
      <div className={`ai-think-body ${collapsed ? 'collapsed' : ''}`}>
        {body || (open ? '' : '…')}
      </div>
    </div>
  );
}

export function AiText({ text, streaming = false }: { text: string; streaming?: boolean }) {
  const segments = parseModelText(text);
  if (!segments.length) return null;
  return (
    <div className="ai-text">
      {segments.map((segment, index) => {
        if (segment.kind === 'text') {
          return (
            <span className="ai-plain" key={index}>
              {segment.text}
            </span>
          );
        }
        if (segment.kind === 'think') {
          return (
            <ThinkBlock
              key={index}
              text={segment.text}
              open={Boolean(segment.open) && streaming}
            />
          );
        }
        return (
          <div className="ai-tag" key={index}>
            <span className="ai-tag-label">{segment.name}</span>
            <div className="ai-tag-body">{segment.text.trim()}</div>
          </div>
        );
      })}
    </div>
  );
}
