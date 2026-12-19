// Draws a piece of our own inline-styled HTML as a PNG, for pasting as a picture where an email
// app would change a table's look. Browser only: an SVG holding the HTML is drawn on a canvas.

const SCALE = 2; // sharp on high-resolution screens
const PAD = 2;   // keeps the outer border from being cut off

export async function htmlToPng(html: string): Promise<Blob> {
  const box = document.createElement('div');
  // Attached only to measure it; off screen and at its natural width
  box.style.cssText = 'position:fixed;left:-10000px;top:0;width:max-content;background:#ffffff;';
  box.innerHTML = html;
  document.body.appendChild(box);
  let width: number, height: number;
  try {
    const r = box.getBoundingClientRect();
    width = Math.ceil(r.width) + PAD * 2;
    height = Math.ceil(r.height) + PAD * 2;
  } finally { box.remove(); }

  box.style.cssText = `padding:${PAD}px;width:max-content;background:#ffffff;`;
  const xhtml = new XMLSerializer().serializeToString(box);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%">${xhtml}</foreignObject></svg>`;
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await img.decode();

  const canvas = document.createElement('canvas');
  canvas.width = width * SCALE;
  canvas.height = height * SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No canvas');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(SCALE, SCALE);
  ctx.drawImage(img, 0, 0);
  return new Promise((ok, fail) => canvas.toBlob(b => (b ? ok(b) : fail(new Error('No picture'))), 'image/png'));
}
