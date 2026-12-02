// Extracts plain text from a PDF in the browser with PDF.js (loaded on demand from the
// same CDN build the legacy planner used, so it isn't in the main bundle).
const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
const WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

interface TextItem { str: string; transform: number[] }
interface PdfJs {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument(src: { data: ArrayBuffer }): { promise: Promise<{
    numPages: number;
    getPage(n: number): Promise<{ getTextContent(): Promise<{ items: TextItem[] }> }>;
  }> };
}

let loading: Promise<PdfJs> | null = null;
function loadPdfJs(): Promise<PdfJs> {
  const w = window as unknown as { pdfjsLib?: PdfJs };
  if (w.pdfjsLib) return Promise.resolve(w.pdfjsLib);
  loading ??= new Promise<PdfJs>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = PDFJS;
    s.onload = () => (w.pdfjsLib ? resolve(w.pdfjsLib) : reject(new Error('PDF reader did not load')));
    s.onerror = () => { loading = null; reject(new Error('Could not load the PDF reader — check your connection')); };
    document.head.appendChild(s);
  });
  return loading;
}

/** Page text with line breaks kept (items grouped by their y position, left to right). */
export async function pdfText(file: File): Promise<string> {
  const pdfjs = await loadPdfJs();
  pdfjs.GlobalWorkerOptions.workerSrc = WORKER;
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  let text = '';
  for (let p = 1; p <= pdf.numPages; p++) {
    const content = await (await pdf.getPage(p)).getTextContent();
    const byY = new Map<number, { str: string; x: number }[]>();
    for (const it of content.items) {
      if (!it.str.trim()) continue;
      const y = Math.round(it.transform[5]);
      (byY.get(y) ?? byY.set(y, []).get(y)!).push({ str: it.str, x: it.transform[4] });
    }
    const lines = [...byY.keys()].sort((a, b) => b - a) // PDF y runs bottom-up
      .map(y => byY.get(y)!.sort((a, b) => a.x - b.x).map(i => i.str).join(' '));
    text += lines.join('\n') + '\n';
  }
  return text;
}
