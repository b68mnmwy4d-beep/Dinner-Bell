// Reads a store ad from a PDF or a picture, on the phone: nothing is uploaded.
// Most PDFs hold real text. A page that is only a picture is read by text recognition instead,
// which is slower and makes more mistakes. Both readers are large, so they load only when used.
import type Tesseract from 'tesseract.js';
import { readPage, toLines, type Piece } from './adLayout';
import { today } from './dates';
import { findSaleEnd } from './sales';

/** Recognizing text takes several seconds a page. */
const MAX_PAGES = 30;
const MAX_PICTURES = 12;
/** Wide enough for small print, small enough for a phone's memory. */
const PICTURE_WIDTH = 2000;
/** With fewer deals than this in a page's text, the prices are probably drawn as pictures. */
const FEW_DEALS = 3;

/** Words on a page worth a second look. */
const MAX_LOOKS = 40;

type Progress = (message: string) => void;
type Recognize = (canvas: HTMLCanvasElement) => Promise<Piece[]>;

/** The ad as text with one deal per line, ready for parseAd. */
export async function readAdFiles(files: File[], onProgress: Progress): Promise<string> {
  const deals: string[] = [];
  let words = '';
  let pictures = 0;
  let worker: { recognize: Recognize; stop: () => Promise<unknown> } | undefined;
  const recognize: Recognize = async (canvas) => {
    worker ??= await startRecognizer();
    return worker.recognize(canvas);
  };
  const add = (pieces: Piece[], found: string[]) => {
    deals.push(...found);
    words += `${toLines(pieces).map((l) => l.text).join('\n')}\n`;
  };

  try {
    for (const file of files) {
      if (!isPdf(file)) {
        if (pictures++ >= MAX_PICTURES) break;
        onProgress(files.length > 1 ? `Reading picture ${pictures} of ${files.length}…` : 'Reading the picture…');
        const pieces = await recognize(await drawPicture(file));
        add(pieces, readPage(pieces));
        continue;
      }
      const pdf = await openPdf(file);
      try {
        const pages = Math.min(pdf.numPages, MAX_PAGES);
        for (let n = 1; n <= pages; n++) {
          onProgress(`Reading page ${n} of ${pages}…`);
          const page = await pdf.getPage(n);
          let pieces = await pageText(page);
          let found = readPage(pieces);
          if (found.length < FEW_DEALS && pictures < MAX_PICTURES) {
            pictures++;
            onProgress(`Reading page ${n} of ${pages}. It's a picture, so this takes longer…`);
            const seen = await recognize(await drawPage(page));
            const better = readPage(seen);
            if (better.length > found.length) [pieces, found] = [seen, better];
          }
          add(pieces, found);
          page.cleanup();
        }
      } finally {
        await pdf.loadingTask.destroy();
      }
    }
  } finally {
    await worker?.stop();
  }
  const end = findSaleEnd(words, today());
  const [y, m, d] = (end ?? '').split('-');
  return [...(end ? [`Valid through ${Number(m)}/${Number(d)}/${y}`] : []), ...deals].join('\n');
}

const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

async function openPdf(file: File) {
  const [pdfjs, { default: workerSrc }] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
  return pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
}
type Page = Awaited<ReturnType<Awaited<ReturnType<typeof openPdf>>['getPage']>>;

async function pageText(page: Page): Promise<Piece[]> {
  const { height, width } = page.getViewport({ scale: 1 });
  const { items } = await page.getTextContent();
  return items.flatMap((i) => {
    if (!('str' in i) || !i.str.trim()) return [];
    const [, b, , d, x, y] = i.transform as number[];
    // Skip sideways text. The size covers letters that hang below the line too, so trim it to the capitals.
    if (Math.abs(b) > Math.abs(d)) return [];
    const h = Math.abs(d) * 0.72;
    // Print this fine is on a drawn label, not in the ad.
    if (h < width * 0.005) return [];
    return [{ text: i.str.trim(), x, y: height - y - h, w: i.width, h }];
  });
}

async function drawPage(page: Page): Promise<HTMLCanvasElement> {
  const viewport = page.getViewport({ scale: PICTURE_WIDTH / page.getViewport({ scale: 1 }).width });
  const canvas = blank(viewport.width, viewport.height);
  await page.render({ canvas, viewport }).promise;
  return canvas;
}

async function drawPicture(file: File): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    // A long screenshot stays narrower, because phones limit how many pixels a canvas can hold.
    const scale = Math.min(PICTURE_WIDTH / img.naturalWidth, Math.sqrt(12_000_000 / (img.naturalWidth * img.naturalHeight)));
    const canvas = blank(img.naturalWidth * scale, img.naturalHeight * scale);
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function blank(w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w);
  canvas.height = Math.round(h);
  return canvas;
}

async function startRecognizer() {
  const { createWorker, PSM } = (await import('tesseract.js')).default;
  // Served with the app (see vite.config.ts), not from tesseract's usual outside server.
  const base = new URL('ocr/', document.baseURI).href;
  const worker = await createWorker('eng', 1, { workerPath: `${base}worker.min.js`, corePath: base, langPath: base, workerBlobURL: false });
  const lookAgain = async (canvas: HTMLCanvasElement, p: Piece): Promise<string> => {
    const pad = Math.round(p.h * 0.25);
    const crop = blank(p.w + p.h * 0.9 + pad, p.h + pad * 2);
    const ctx = crop.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, crop.width, crop.height);
    ctx.drawImage(canvas, pad - p.x, pad - p.y);
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE });
    const { data } = await worker.recognize(crop);
    return data.text.trim();
  };
  const readWords = async (canvas: HTMLCanvasElement, mode: Tesseract.PSM) => {
    await worker.setParameters({ tessedit_pageseg_mode: mode });
    const { data } = await worker.recognize(canvas, {}, { blocks: true });
    return (data.blocks ?? [])
      .flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)))
      .map((w) => ({ text: w.text, sure: w.confidence, x: w.bbox.x0, y: w.bbox.y0, w: w.bbox.x1 - w.bbox.x0, h: w.bbox.y1 - w.bbox.y0 }));
  };
  const recognize: Recognize = async (canvas) => {
    darkenRed(canvas);
    let seen = await readWords(canvas, PSM.SPARSE_TEXT);
    // Each way of searching a page skips some big prices, so add the ones that only the other way finds.
    for (const w of await readWords(canvas, PSM.AUTO)) {
      if (!/\d|^off$/i.test(w.text) || seen.some((o) => o.sure > Math.min(40, w.sure) && overlaps(o, w))) continue;
      seen = seen.filter((o) => !overlaps(o, w));
      seen.push(w);
    }
    const heights = seen.filter((w) => w.sure > 60 && /[a-z]{3}/i.test(w.text)).map((w) => w.h).sort((a, b) => a - b);
    const usual = heights[heights.length >> 1] ?? 0;

    const pieces: Piece[] = [];
    let looks = 0;
    for (const w of seen) {
      const big = w.h > usual * 1.6;
      let text = fixPrice(w.text, big);
      const isPrice = /^(?:\d\/)?\$\d+(?:\.\d\d)?(?:\/lb\.?)?$/.test(text);
      // Some words are easy to get wrong, so read them again, closer up and with what's right of them.
      if (/^\$\d{1,2}$/.test(text) && looks < MAX_LOOKS) {
        looks++;
        text = wholePrice(text, await lookAgain(canvas, w), w.w > w.h * 1.5 || hasInkAfter(canvas, w));
      } else if (big && /^\d{2}$/.test(text) && w.sure < 80 && looks < MAX_LOOKS) {
        looks++;
        text = /^(\d{2})\s?%/.exec(await lookAgain(canvas, w))?.[1] ?? '';
      } else if (w.sure <= (isPrice || /^\d{2}% off$/.test(text) ? 10 : 40)) continue;
      // A "$" by itself lost its number, and must not be joined to a stray one.
      if (text && text !== '$') pieces.push({ text, x: w.x, y: w.y, w: w.w, h: w.h });
    }
    canvas.width = canvas.height = 0; // frees the memory right away on iPhones
    return pieces;
  };
  return { recognize, stop: () => worker.terminate() };
}

/** Sale prices are mostly red, which the recognizer misses. In the green part of the color, red is as dark as black. */
function darkenRed(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = image.data;
  for (let i = 0; i < px.length; i += 4) px[i] = px[i + 2] = px[i + 1];
  ctx.putImageData(image, 0, 0);
}

/**
 * Undo the usual misreadings of ad prices:
 * raised cents lose their point ("$299"), "/lb" becomes "/Ib" or "/1b", and in "2/$5" the "$" turns into another sign or digit.
 * `big` says the word is in much larger type than the rest, where a bare "279" or "2/5" is a price too.
 */
export function fixPrice(word: string, big = false): string {
  const s = word
    .replace(/\/[I1|]b\b/, '/lb')
    .replace(/^(\d\/)[%S§°¢&3589](\d{1,2})$/, '$1$$$2')
    .replace(/^(\$\d{1,2})[°*'"”]+$/, '$1') // cents too small to read
    .replace(/^s\w{1,4}ct$/i, 'Select');
  if (big && /^\d\/\d{1,2}$/.test(s)) return s.replace('/', '/$');
  const percent = /^(\d{2})\d?%$/.exec(s); // "102%" is a "10%" that ran into its "off"
  if (big && percent) return `${percent[1]}% off`;
  if (big && /^\d{3,4}$/.test(s)) return `$${s.slice(0, -2)}.${s.slice(-2)}`;
  return s.replace(/^((?:\d\/)?\$\d{1,2})(\d{2})(?=$|\/|[a-z])/i, '$1.$2');
}

const overlaps = (a: Piece, b: Piece) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Is something printed right after this word, such as cents that weren't recognized? */
function hasInkAfter(canvas: HTMLCanvasElement, p: Piece): boolean {
  const gap = Math.round(p.h * 0.06);
  const { data } = canvas.getContext('2d')!.getImageData(p.x + p.w + gap, p.y, Math.max(1, Math.round(p.h * 0.45)), p.h);
  let min = 255;
  let max = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue; // past the edge of the picture
    min = Math.min(min, data[i]);
    max = Math.max(max, data[i]);
  }
  return max - min > 90;
}

/** Groceries at a bare "$27" are nearly always a misread "$2.79", so only one digit passes. "$2" may be "$2.99" with its small cents missed. Keep it only if a second look agrees; no price is better than a wrong one. */
export function wholePrice(first: string, second: string, inkAfter: boolean): string {
  const m = /^\$\s?(\d)(?:[\s.]*(\d{2}))?$/.exec(second);
  if (!m || `$${m[1]}` !== first) return '';
  return m[2] ? `${first}.${m[2]}` : inkAfter ? '' : first;
}
