import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildPdfPageFileName,
  convertSelectedPdfPagesToFiles,
  renderPdfThumbnails,
} from '../src/utils/pdfToImages.js';

test('buildPdfPageFileName sanitizes basename and appends page number and extension', () => {
  assert.equal(
    buildPdfPageFileName('SBH 3 BNR SHOWROOM NO.1.pdf', 2, 'image/webp'),
    'SBH-3-BNR-SHOWROOM-NO.1-page-2.webp'
  );
  assert.equal(
    buildPdfPageFileName('Tower Brochure.PDF', 10, 'image/jpeg'),
    'Tower-Brochure-page-10.jpg'
  );
});

test('pdfToImages functions safely no-op in Node SSR without document/window', async () => {
  const mockPdf = new Blob([Buffer.from('%PDF-1.4')], { type: 'application/pdf' });
  const thumbs = await renderPdfThumbnails(mockPdf, 10);
  assert.deepEqual(thumbs, []);

  const converted = await convertSelectedPdfPagesToFiles(mockPdf, [1, 2]);
  assert.deepEqual(converted, []);
});

test('ShareIntakeScreen wires Extract Pages as Images button and PdfPagePickerModal', () => {
  const src = fs.readFileSync(
    path.resolve(process.cwd(), 'src/screens/ShareIntakeScreen.tsx'),
    'utf8'
  );
  assert.match(src, /PdfPagePickerModal/);
  assert.match(src, /Extract Pages as Images/);
});
