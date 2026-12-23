// Turns the words on an ad page, with their positions, into one "name: price" line per deal.
// An ad is a poster, not a document, so what belongs together is decided by distance.
import { dealOf, isPrice, isProductName, nameOf } from './sales';

export interface Piece {
  text: string;
  /** Left and top edge; y grows downwards. */
  x: number;
  y: number;
  w: number;
  h: number;
}

const right = (p: Piece) => p.x + p.w;
const bottom = (p: Piece) => p.y + p.h;
const middle = (p: Piece) => p.y + p.h / 2;

function join(pieces: Piece[], text: string): Piece {
  const x = Math.min(...pieces.map((p) => p.x));
  const y = Math.min(...pieces.map((p) => p.y));
  return { text, x, y, w: Math.max(...pieces.map(right)) - x, h: Math.max(...pieces.map(bottom)) - y };
}

/** Is b straight after a, on its line or raised beside it? */
const follows = (a: Piece, b: Piece, gap: number) =>
  b.x >= right(a) - a.h * 0.25 && b.x - right(a) <= gap && middle(b) >= a.y - a.h * 0.1 && middle(b) <= bottom(a);

/** Ads set prices as a small "$", a big "2", a raised "99" and an "lb". Make that "$2.99/lb". */
export function joinPrices(pieces: Piece[]): Piece[] {
  const used = new Set<Piece>();
  const out: Piece[] = [];
  pieces = pieces.map((p) => (/^\d{1,2}\.\d{2}$/.test(p.text) ? { ...p, text: `$${p.text}` } : p));
  const free = (p: Piece, big: Piece) => p !== big && !used.has(p);
  for (const big of [...pieces].sort((a, b) => b.h - a.h)) {
    if (used.has(big)) continue;
    const m = /^((?:\d\s*(?:\/|for)\s*)?)(\$?)\s?(\d{1,3})$/i.exec(big.text);
    if (!m) continue;
    const dollar = m[2] ? undefined : pieces.find((p) => free(p, big) && p.text === '$' && Math.abs(big.x - right(p)) <= big.h * 0.3 && middle(p) >= big.y - big.h * 0.1 && middle(p) <= bottom(big));
    const cents = pieces.find((p) => free(p, big) && /^\d{2}$/.test(p.text) && p.h < big.h * 0.8 && follows(big, p, big.h * 0.3));
    const cent = pieces.find((p) => free(p, big) && p.text === '¢' && follows(big, p, big.h * 0.3));
    if (!cents && !dollar && !cent && !m[2]) continue;
    const parts = [big, dollar, cents, cent].filter((p): p is Piece => !!p);
    const whole = join(parts, '');
    const unit = pieces.find((p) => free(p, big) && !parts.includes(p) && /^(?:\/|per )?\s*(?:lb|ea|each)\.?$/i.test(p.text) && p.h < big.h && (follows(big, p, big.h) || follows(whole, p, big.h * 0.4)));
    if (unit) parts.push(unit);
    parts.forEach((p) => used.add(p));
    const amount = cent ? `${m[3]}¢` : `$${m[3]}${cents ? `.${cents.text}` : ''}`;
    out.push(join(parts, `${m[1]}${amount}${unit ? `/${unit.text.replace(/^(?:\/|per )\s*|\.$/gi, '').trim()}` : ''}`));
  }
  return [...pieces.filter((p) => !used.has(p)), ...out];
}

/** A big "50" with a small "%" and "off" stacked beside it is "50% off". */
export function joinPercents(pieces: Piece[]): Piece[] {
  const used = new Set<Piece>();
  const out: Piece[] = [];
  for (const big of pieces) {
    if (!/^\d{2}%?$/.test(big.text)) continue;
    const beside = pieces.filter((p) => p !== big && !used.has(p) && p.h < big.h * 0.8 && follows(big, p, big.h * 0.6));
    const off = beside.find((p) => /^off$/i.test(p.text));
    if (!off) continue;
    // The "%" itself may be there, or misread as something like "%o".
    const parts = [big, off, ...beside.filter((p) => /%/.test(p.text))];
    parts.forEach((p) => used.add(p));
    out.push(join(parts, `${big.text.replace('%', '')}% off`));
  }
  return [...pieces.filter((p) => !used.has(p)), ...out];
}

export function toLines(pieces: Piece[]): Piece[] {
  const lines: Piece[][] = [];
  for (const p of [...pieces].sort((a, b) => a.x - b.x)) {
    const line = lines.find((l) => {
      const last = l[l.length - 1];
      const size = Math.min(last.h, p.h);
      return Math.max(last.h, p.h) < size * 1.6 && Math.abs(middle(last) - middle(p)) < size * 0.5 && p.x - right(last) < size && p.x > last.x;
    });
    if (line) line.push(p);
    else lines.push([p]);
  }
  return lines
    .map((l) => {
      // Some PDFs place every letter separately, so only a real gap is a space.
      const text = l.reduce((s, p, i) => s + (i && p.x - right(l[i - 1]) > p.h * 0.12 ? ' ' : '') + p.text, '');
      return join(l, text.replace(/\s+/g, ' ').trim());
    })
    .sort((a, b) => a.y - b.y || a.x - b.x);
}

const gapX = (a: Piece, b: Piece) => Math.max(0, a.x - right(b), b.x - right(a));
const gapY = (a: Piece, b: Piece) => Math.max(0, a.y - bottom(b), b.y - bottom(a));

/** Stack lines that sit right under each other. */
function toBlocks(lines: Piece[], maxGap: number): Piece[][] {
  const blocks: Piece[][] = [];
  for (const l of lines) {
    const home = blocks.find((b) =>
      b.some((o) => {
        const small = Math.min(o.h, l.h);
        const large = Math.max(o.h, l.h);
        return large < small * 1.8 && gapX(o, l) === 0 && gapY(o, l) < Math.max(small * maxGap, large * 0.8);
      }),
    );
    if (home) home.push(l);
    else blocks.push([l]);
  }
  return blocks;
}

const distance = (a: Piece, b: Piece) => Math.hypot(gapX(a, b), gapY(a, b));

type Side = 'above' | 'below' | 'beside';
/** Where the price sits, seen from the name. */
const sideOf = (name: Piece, deal: Piece): Side => (gapY(name, deal) === 0 ? 'beside' : deal.y > name.y ? 'below' : 'above');

/** One "name: price" line per deal on the page. */
export function readPage(pieces: Piece[]): string[] {
  // "Sale" is a label, and often in larger type than the product it's in front of.
  const lines = toLines(joinPrices(joinPercents(pieces.filter((p) => p.text.trim() && p.h > 0 && !/^sale$/i.test(p.text)))));
  const out: string[] = [];
  const names: Piece[] = [];
  const deals: Piece[] = [];
  const extras: Piece[] = [];

  const nameLines: Piece[] = [];
  const dealLines: Piece[] = [];
  for (const l of lines) {
    if (/\bcoupon\b/i.test(l.text)) continue;
    const named = isProductName(l.text);
    if (!isPrice(l.text)) {
      if (named) nameLines.push(l);
    } else if (/^(?:save|was|reg)/i.test(l.text)) {
      if (!named) extras.push(l);
    } else if (named) out.push(l.text);
    else dealLines.push(l);
  }
  for (const b of toBlocks(nameLines, 1.1)) {
    // The product is in the larger type; sizes and flavors are smaller.
    const top = Math.max(...b.map((l) => l.h));
    const title = b.filter((l) => l.h > top * 0.7).slice(0, 6);
    const name = title.map((l) => l.text).join(' ');
    names.push(join(b, nameOf(name) || name));
  }
  for (const b of toBlocks(dealLines, 0.6)) deals.push(join(b, b.map((l) => l.text).join(' ')));
  // A small "BOGO" right above a big "50% off" is one offer.
  for (const small of deals.filter((d) => /^(?:bogo|buy\b.*)$/i.test(d.text))) {
    const big = deals.find((d) => /^\d+% off$/i.test(d.text) && gapX(d, small) === 0 && d.y >= small.y && gapY(d, small) < small.h);
    if (big) deals.splice(deals.indexOf(small), 1), deals.splice(deals.indexOf(big), 1, join([small, big], `${small.text} ${big.text}`));
  }
  const reach = (d: Piece) => Math.max(d.h * 3, 40);
  const pairs = deals.flatMap((d) =>
    names.map((n) => ({ d, n, side: sideOf(n, d), far: distance(d, n) })).filter((p) => p.far < reach(d)),
  );
  // An ad puts its prices on the same side throughout, so lean towards the usual one.
  const votes: Record<Side, number> = { above: 0, below: 0, beside: 0 };
  for (const d of deals) {
    const near = pairs.filter((p) => p.d === d).sort((a, b) => a.far - b.far)[0];
    if (near) votes[near.side]++;
  }
  const usual = (Object.keys(votes) as Side[]).sort((a, b) => votes[b] - votes[a])[0];
  const cost = (p: (typeof pairs)[number]) => p.far * (p.side === usual ? 0.5 : 1);
  const taken = new Set<Piece>();
  for (const p of pairs.sort((a, b) => cost(a) - cost(b))) {
    if (taken.has(p.d) || taken.has(p.n)) continue;
    taken.add(p.d).add(p.n);
    out.push(`${p.n.text}: ${dealOf(p.d.text)}`);
  }
  // "Save $3" is only a deal of its own when its product has no price.
  for (const e of extras) {
    const n = [...names].sort((a, b) => distance(a, e) - distance(b, e))[0];
    if (!n || taken.has(n) || distance(n, e) > reach(e)) continue;
    taken.add(n);
    out.push(`${n.text}: ${dealOf(e.text)}`);
  }
  return out;
}
