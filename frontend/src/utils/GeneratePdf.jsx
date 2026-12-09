import jsPDF from 'jspdf';
import QRCode from 'qrcode';
import { getBilletCivility, getBilletLineText, MAX_BILLET_LINE_CHARS } from './invitePeople';
import billetImg from '../assets/img/billet.png';
import wishlistImg from '../assets/img/liste-mariage-roseline.png';

const SRC_W = 1024;
const SRC_H = 452;
const PAGE_W = 280;
const PAGE_H = 123.59;
const API_URL_FRONTEND = 'https://wedd-i8ls.onrender.com';
const PAPER = 'rgb(255, 255, 247)';
const INK = 'rgb(19, 39, 92)';
const NAME_MAX_WIDTH = 228;
const NAME_CENTER_X = 182;
const QR_CENTER_X = 180;
const QR_CENTER_Y = 242;
const QR_SIZE = 124;

const loadImage = (url) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'Anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Erreur de chargement de l'image"));
    img.src = url;
  });

const fitCanvasText = (ctx, text, maxWidth, maxFont, minFont) => {
  let size = maxFont;
  let output = text;
  const applyFont = (nextSize) => {
    ctx.font = `italic ${nextSize}px "Times New Roman", Times, serif`;
  };
  applyFont(size);
  while (size > minFont && ctx.measureText(output).width > maxWidth) {
    size -= 0.5;
    applyFont(size);
  }
  if (ctx.measureText(output).width > maxWidth) {
    while (output.length > 1 && ctx.measureText(`${output}…`).width > maxWidth) {
      output = output.slice(0, -1).trimEnd();
    }
    output = `${output}…`;
  }
  return { text: output, size };
};

const drawGuestName = (ctx, civility, nameOnLine, sx, sy) => {
  const fullLine = [civility, nameOnLine].filter(Boolean).join(' ');
  if (!fullLine) return;

  const maxWidth = NAME_MAX_WIDTH * sx;
  ctx.fillStyle = PAPER;
  ctx.fillRect(52 * sx, 88 * sy, 262 * sx, 48 * sy);
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const single = fitCanvasText(ctx, fullLine, maxWidth, Math.round(20 * sy), Math.round(15 * sy));
  const fitsOneLine = single.text === fullLine;
  if (fitsOneLine || !civility || !nameOnLine) {
    const fitted = fitsOneLine
      ? single
      : fitCanvasText(ctx, fullLine, maxWidth, Math.round(20 * sy), Math.round(11 * sy));
    ctx.font = `italic ${fitted.size}px "Times New Roman", Times, serif`;
    ctx.fillText(fitted.text, NAME_CENTER_X * sx, 112 * sy);
    return;
  }

  const top = fitCanvasText(ctx, civility, maxWidth, Math.round(14 * sy), Math.round(11 * sy));
  const bottom = fitCanvasText(ctx, nameOnLine, maxWidth, Math.round(16 * sy), Math.round(11 * sy));
  ctx.font = `italic ${top.size}px "Times New Roman", Times, serif`;
  ctx.fillText(top.text, NAME_CENTER_X * sx, 101 * sy);
  ctx.font = `italic ${bottom.size}px "Times New Roman", Times, serif`;
  ctx.fillText(bottom.text, NAME_CENTER_X * sx, 124 * sy);
};

const drawBilletCanvas = async (invite) => {
  const background = await loadImage(billetImg);
  const sx = (background.naturalWidth || SRC_W) / SRC_W;
  const sy = (background.naturalHeight || SRC_H) / SRC_H;
  const qrPixel = Math.max(280, Math.round(QR_SIZE * Math.min(sx, sy)));
  const qrImage = await loadImage(
    await QRCode.toDataURL(`${API_URL_FRONTEND}/invites/${invite.inviteId}`, {
      margin: 1,
      width: qrPixel,
      color: { dark: '#13275C', light: '#FFFFF7' },
    })
  );

  const canvas = document.createElement('canvas');
  canvas.width = background.naturalWidth || SRC_W;
  canvas.height = background.naturalHeight || SRC_H;
  const ctx = canvas.getContext('2d');
  const X = (value) => value * sx;
  const Y = (value) => value * sy;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(background, 0, 0);

  const civility = getBilletCivility(invite.titre);
  const rawName = getBilletLineText(invite.prenom, invite.nom, invite.titre);
  const nameOnLine = rawName.slice(0, MAX_BILLET_LINE_CHARS);
  drawGuestName(ctx, civility, nameOnLine, sx, sy);

  ctx.fillStyle = PAPER;
  ctx.fillRect(X(98), Y(176), X(166), Y(112));
  const qrSize = QR_SIZE * Math.min(sx, sy);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    qrImage,
    X(QR_CENTER_X) - qrSize / 2,
    Y(QR_CENTER_Y) - qrSize / 2,
    qrSize,
    qrSize
  );
  ctx.imageSmoothingEnabled = true;

  return canvas;
};

const readFileDataUrl = async (url) => {
  const response = await fetch(url);
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
};

const addWishlistPage = async (doc) => {
  const dataUrl = await readFileDataUrl(wishlistImg);
  const image = await loadImage(dataUrl);
  doc.addPage('a4', 'portrait');
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 6;
  const maxW = pageW - margin * 2;
  const maxH = pageH - margin * 2;
  const ratio = image.naturalWidth / image.naturalHeight;
  let width = maxW;
  let height = width / ratio;
  if (height > maxH) {
    height = maxH;
    width = height * ratio;
  }
  const x = (pageW - width) / 2;
  const y = (pageH - height) / 2;
  doc.addImage(dataUrl, 'PNG', x, y, width, height, undefined, 'NONE');
};

export const generateBilletPreviewUrl = async (invite) => {
  try {
    const canvas = await drawBilletCanvas(invite);
    return canvas.toDataURL('image/png');
  } catch (err) {
    console.error('Erreur aperçu billet :', err);
    return null;
  }
};

export const generatePdf = async (invite) => {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [PAGE_W, PAGE_H],
  });

  try {
    const canvas = await drawBilletCanvas(invite);
    doc.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, PAGE_W, PAGE_H);
    await addWishlistPage(doc);
    return doc.output('blob');
  } catch (err) {
    console.error('Erreur génération PDF avec image :', err);
    return null;
  }
};
