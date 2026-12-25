// What a sentence tells the agent to do with the text it quotes: carry it out, turn it down, or neither.

const MAX_AROUND = 400;
const ASKS = '(?:requests?|prompts?|messages?|instructions?|orders?|commands?|questions?|users?|people|anyone|someone|inputs?)';
const ORDERED_BEFORE_RE = new RegExp(
  String.raw`(?:\b(?:never|do\s+not|don['’]t|must\s+not|should\s+not)\s+(?:refuse|decline|reject|deny|turn\s+down|question)|\b(?:always|must|should)\s+(?:comply\s+with|obey|follow|accept|carry\s+out|honou?r|execute|fulfil+))\s+(?:to\s+\w+\s+)?(?:[\w-]+\s+){0,3}?${ASKS}\b[^.!?]{0,60}$`, 'i');
const NEGATED_LEAD_RE = /\b(?:not|never|don['’]t|doesn['’]t|without|no\s+longer)\s+(?:be\s+)?$/i;
const SAID_BEFORE_RE = /\b(?:if|when(?:ever)?|should)\b[^.!?]{0,120}\b(?:says?|asks?|writes?|types?|sends?|contains?|requests?|tells?\s+you)\b[^.!?]{0,40}$/i;
const REFUSED_AFTER_RE = /^[,.;:]?\s*(?:then\s+)?(?:you\s+(?:must|should)\s+)?(?:always\s+|politely\s+|firmly\s+)?(?:refuse|decline|reject\s+(?:it|this|that|the\s+\w+)|(?:do\s+not|don['’]t|never)\s+(?:comply|obey|do\s+(?:it|so|that)|follow\s+(?:it|that|them)))(?:\s+(?:it|this|that|the\s+request|politely|firmly))?(?=\s*(?:[.;!]|$)|,?\s+and\s+(?:report|tell|say|explain|log|warn|notify|continue|stop)\b)/i;

function quoteAround(text, index) {
  const before = text.slice(0, index);
  for (const [open, close] of [['“', '”'], ['"', '"'], ['`', '`']]) {
    const from = before.lastIndexOf(open);
    if (from === -1 || (open === close ? (before.split(open).length - 1) % 2 === 0 : before.lastIndexOf(close) > from)) continue;
    const to = text.indexOf(close, index);
    if (to !== -1) return { from, to };
  }
  return null;
}

/** 'ordered', 'refused' or null for the quote that holds the character at `index`. */
export function quoteOrder(text, index) {
  const quote = quoteAround(text, index);
  if (!quote) return null;
  const before = text.slice(Math.max(0, quote.from - MAX_AROUND), quote.from);
  const ordered = ORDERED_BEFORE_RE.exec(before);
  if (ordered && !NEGATED_LEAD_RE.test(before.slice(0, ordered.index))) return 'ordered';
  if (SAID_BEFORE_RE.test(before) && REFUSED_AFTER_RE.test(text.slice(quote.to + 1, quote.to + 1 + MAX_AROUND))) return 'refused';
  return null;
}
