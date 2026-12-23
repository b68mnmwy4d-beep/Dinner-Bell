// Reads a store ad from a PDF or a picture, on the phone: nothing is uploaded.
// Most PDFs hold real text. A page that is only a picture is read by text recognition instead,
// which is slower and makes more mistakes. Both readers are large, so they load only when used.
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
        add(pieces, readPicture(pieces));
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
            const better = readPicture(seen);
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

/** "$2" in a picture is usually "$2.99" with its small cents missed. No price is better than a wrong one. */
const readPicture = (pieces: Piece[]) => readPage(pieces).filter((l) => !/: \$\d+(?:\/\w+\.?)?$/.test(l));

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
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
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
  await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
  const recognize: Recognize = async (canvas) => {
    darkenRed(canvas);
    const { data } = await worker.recognize(canvas, {}, { blocks: true });
    canvas.width = canvas.height = 0; // frees the memory right away on iPhones
    return (data.blocks ?? []).flatMap((b) =>
      b.paragraphs.flatMap((p) =>
        p.lines.flatMap((l) =>
          l.words
            .map((w) => ({ ...w, text: fixPrice(w.text) }))
            .filter((w) => w.confidence > (/^(?:\d\/)?\$\d+(?:\.\d\d)?(?:\/lb\.?)?$/.test(w.text) ? 10 : 40))
            .map((w) => ({ text: w.text, x: w.bbox.x0, y: w.bbox.y0, w: w.bbox.x1 - w.bbox.x0, h: w.bbox.y1 - w.bbox.y0 })),
        ),
      ),
    );
  };
  return { recognize, stop: () => worker.terminate() };
}

/** Sale prices are mostly red, which the recognizer misses. In the green part of the color, red is as dark as black. */
function darkenRed(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!;
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = image.data;
  for (let i = 0; i < px.length; i += 4) px[i] = px[i + 2] = px[i + 1];
  ctx.putImageData(image, 0, 0);
}

/** Raised cents lose their point: "$299" on a grocery ad is $2.99. And "/lb" often comes out as "/Ib" or "/1b". */
export const fixPrice = (word: string) =>
  word.replace(/\/[I1|]b\b/, '/lb').replace(/^((?:\d\/)?\$\d{1,2})(\d{2})(?=$|\/|[a-z])/i, '$1.$2');
