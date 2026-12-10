import type { JSONContent } from '@tiptap/react';
import { escapeHtml } from '../lib/utils';
import { docPages } from './model';
import { DEFAULT_PAGE_SETUP, pageMetrics, type Doc } from './types';
import { zip } from './zip';

/* ------------------------------ Block model ------------------------------ */

interface Run {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

type BlockKind = 'p' | 'h1' | 'h2' | 'h3' | 'quote' | 'code' | 'rule' | 'item';

interface Block {
  kind: BlockKind;
  runs: Run[];
}

const textOf = (runs: Run[]) => runs.map((run) => run.text).join('');

function inlineRuns(node: JSONContent): Run[] {
  if (node.type === 'text') {
    const marks = node.marks ?? [];
    return [
      {
        text: node.text ?? '',
        bold: marks.some((mark) => mark.type === 'bold'),
        italic: marks.some((mark) => mark.type === 'italic'),
        underline: marks.some((mark) => mark.type === 'underline'),
      },
    ];
  }
  if (node.type === 'hardBreak') return [{ text: '\n', bold: false, italic: false, underline: false }];
  if (node.type === 'image') {
    return [
      {
        text: `[${node.attrs?.alt ?? 'Bild'}]`,
        bold: false,
        italic: false,
        underline: false,
      },
    ];
  }
  return (node.content ?? []).flatMap(inlineRuns);
}

function collect(node: JSONContent, blocks: Block[], item = false): void {
  const kids = node.content ?? [];
  const heading = /^heading(\d)?$/.exec(node.type ?? '');
  if (heading) {
    const level = Number(node.attrs?.level ?? 1);
    blocks.push({ kind: level >= 3 ? 'h3' : level === 2 ? 'h2' : 'h1', runs: kids.flatMap(inlineRuns) });
    return;
  }
  switch (node.type) {
    case 'paragraph': {
      const runs = kids.flatMap(inlineRuns);
      if (runs.length || !item) blocks.push({ kind: item ? 'item' : 'p', runs });
      return;
    }
    case 'listItem':
    case 'taskItem':
      kids.forEach((child) => collect(child, blocks, true));
      return;
    case 'bulletList':
    case 'orderedList':
    case 'taskList':
    case 'doc':
      kids.forEach((child) => collect(child, blocks, item));
      return;
    case 'blockquote':
      blocks.push({ kind: 'quote', runs: kids.flatMap(inlineRuns) });
      return;
    case 'codeBlock':
      blocks.push({ kind: 'code', runs: kids.flatMap(inlineRuns) });
      return;
    case 'horizontalRule':
      blocks.push({ kind: 'rule', runs: [] });
      return;
    case 'table': {
      (node.content ?? []).forEach((row) => {
        const cells = (row.content ?? []).map((cell) =>
          (cell.content ?? []).flatMap(inlineRuns).map((run) => run.text).join(' ').trim(),
        );
        blocks.push({
          kind: 'p',
          runs: [{ text: cells.join(' | '), bold: false, italic: false, underline: false }],
        });
      });
      return;
    }
    case 'canvasBlock':
      blocks.push({
        kind: 'p',
        runs: [{ text: '[Canvas]', bold: false, italic: false, underline: false }],
      });
      return;
    default:
      if (kids.length) kids.forEach((child) => collect(child, blocks, item));
  }
}

export function docBlocks(doc: Doc): Block[] {
  const blocks: Block[] = [];
  docPages(doc).forEach((page) => collect(page, blocks));
  return blocks;
}

/* --------------------------------- Text ---------------------------------- */

export function docToText(doc: Doc): string {
  return docBlocks(doc)
    .map((block) => {
      if (block.kind === 'rule') return '────────';
      const text = textOf(block.runs);
      return block.kind === 'item' ? `• ${text}` : text;
    })
    .join('\n\n');
}

/* ---------------------------------- RTF ---------------------------------- */

const rtfEscape = (text: string) =>
  text.replace(/[\\{}]/g, (char) => `\\${char}`).replace(/[^\x00-\x7f]/g, (char) => {
    const code = char.charCodeAt(0);
    return `\\u${code > 32767 ? code - 65536 : code}?`;
  });

export function docToRtf(doc: Doc, title: string): string {
  const parts = [`{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0 Calibri;}}{\\info{\\title ${rtfEscape(title)}}}`, '\\f0'];
  for (const block of docBlocks(doc)) {
    if (block.kind === 'rule') {
      parts.push('\\pard\\brdrb\\brdrs\\brdrw10\\par');
      continue;
    }
    const size =
      block.kind === 'h1' ? 36 : block.kind === 'h2' ? 30 : block.kind === 'h3' ? 26 : 22;
    const style = block.kind === 'quote' ? '\\i ' : block.kind === 'code' ? '\\f1 ' : '';
    const runs = block.runs
      .map((run) => {
        const marks = `${run.bold ? '\\b ' : ''}${run.italic ? '\\i ' : ''}${
          run.underline ? '\\ul ' : ''
        }`;
        const reset = `${run.bold ? '\\b0 ' : ''}${run.italic ? '\\i0 ' : ''}${
          run.underline ? '\\ul0 ' : ''
        }`;
        return `${marks}${rtfEscape(run.text).replace(/\n/g, '\\line ')}${reset}`;
      })
      .join('');
    const prefix = block.kind === 'item' ? '\\bullet  ' : '';
    parts.push(`\\pard\\f0\\fs${size}${style}${prefix}${runs}\\par`);
  }
  parts.push('}');
  return parts.join('\n');
}

/* --------------------------------- DOCX ---------------------------------- */

const docxRuns = (runs: Run[]) =>
  runs
    .map((run) => {
      const props = `${run.bold ? '<w:b/>' : ''}${run.italic ? '<w:i/>' : ''}${
        run.underline ? '<w:u w:val="single"/>' : ''
      }`;
      const lines = run.text.split('\n');
      return lines
        .map(
          (line, index) =>
            `${index ? '<w:r><w:br/></w:r>' : ''}<w:r>${
              props ? `<w:rPr>${props}</w:rPr>` : ''
            }<w:t xml:space="preserve">${escapeHtml(line)}</w:t></w:r>`,
        )
        .join('');
    })
    .join('');

const docxBlocks = (blocks: Block[]) =>
  blocks
    .map((block) => {
      if (block.kind === 'rule') {
        return '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:color="999999"/></w:pBdr></w:pPr></w:p>';
      }
      const style =
        block.kind === 'h1'
          ? '<w:pStyle w:val="Heading1"/>'
          : block.kind === 'h2'
            ? '<w:pStyle w:val="Heading2"/>'
            : block.kind === 'h3'
              ? '<w:pStyle w:val="Heading3"/>'
              : block.kind === 'quote'
                ? '<w:pStyle w:val="Quote"/>'
                : block.kind === 'code'
                  ? '<w:pStyle w:val="Code"/>'
                  : block.kind === 'item'
                    ? ''
                    : '';
      const prefix =
        block.kind === 'item'
          ? `<w:r><w:t xml:space="preserve">•  </w:t></w:r>`
          : '';
      return `<w:p><w:pPr>${style}</w:pPr>${prefix}${docxRuns(block.runs)}</w:p>`;
    })
    .join('');

export function docToDocx(doc: Doc, title: string): Blob {
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${docxBlocks(
    docBlocks(doc),
  )}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:styleId="Normal" w:default="1"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="240" w:after="120"/></w:pPr><w:rPr><w:b/><w:sz w:val="40"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:rPr><w:i/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/></w:rPr></w:style>
</w:styles>`;
  return zip([
    {
      name: '[Content_Types].xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    },
    {
      name: '_rels/.rels',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    },
    {
      name: 'docProps/core.xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${escapeHtml(
        title,
      )}</dc:title><dc:creator>Yuga</dc:creator></cp:coreProperties>`,
    },
    {
      name: 'word/_rels/document.xml.rels',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    },
    { name: 'word/document.xml', data: document },
    { name: 'word/styles.xml', data: styles },
  ]);
}

/* ---------------------------------- ODT ---------------------------------- */

const odtRuns = (runs: Run[]) =>
  runs
    .map((run) => {
      const style = run.bold ? 'Bold' : run.italic ? 'Italic' : run.underline ? 'Underline' : '';
      const body = escapeHtml(run.text).replace(/\n/g, '<text:line-break/>');
      return style ? `<text:span text:style-name="${style}">${body}</text:span>` : body;
    })
    .join('');

const odtBlocks = (blocks: Block[]) =>
  blocks
    .map((block) => {
      switch (block.kind) {
        case 'h1':
        case 'h2':
        case 'h3':
          return `<text:h text:style-name="Heading" text:outline-level="${
            block.kind === 'h1' ? 1 : block.kind === 'h2' ? 2 : 3
          }">${odtRuns(block.runs)}</text:h>`;
        case 'item':
          return `<text:list><text:list-item><text:p>${odtRuns(block.runs)}</text:p></text:list-item></text:list>`;
        case 'quote':
          return `<text:p text:style-name="Quote">${odtRuns(block.runs)}</text:p>`;
        case 'code':
          return `<text:p text:style-name="Preformatted_20_Text">${odtRuns(block.runs)}</text:p>`;
        case 'rule':
          return '<text:p text:style-name="Rule"/>';
        default:
          return `<text:p text:style-name="Standard">${odtRuns(block.runs)}</text:p>`;
      }
    })
    .join('');

export function docToOdt(doc: Doc, title: string): Blob {
  const content = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.2">
<office:automatic-styles>
<style:style style:name="Bold" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style>
<style:style style:name="Italic" style:family="text"><style:text-properties fo:font-style="italic"/></style:style>
<style:style style:name="Underline" style:family="text"><style:text-properties style:text-underline-style="solid"/></style:style>
<style:style style:name="Standard" style:family="paragraph"/>
<style:style style:name="Heading" style:family="paragraph"><style:text-properties fo:font-size="16pt" fo:font-weight="bold"/></style:style>
<style:style style:name="Quote" style:family="paragraph"><style:text-properties fo:font-style="italic"/></style:style>
<style:style style:name="Rule" style:family="paragraph"><style:paragraph-properties fo:border-bottom="0.5pt solid #999"/></style:style>
</office:automatic-styles>
<office:body><office:text>${odtBlocks(docBlocks(doc))}</office:text></office:body></office:document-content>`;
  const manifest = `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/></manifest:manifest>`;
  const styles = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" office:version="1.2"><office:styles><style:style style:name="Standard" style:family="paragraph" style:class="text"><style:text-properties fo:font-size="11pt"/></style:style></office:styles></office:document-styles>`;
  const meta = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" office:version="1.2"><office:meta><dc:title>${escapeHtml(
    title,
  )}</dc:title><dc:generator>Yuga</dc:generator></office:meta></office:document-meta>`;
  return zip([
    { name: 'mimetype', data: 'application/vnd.oasis.opendocument.text' },
    { name: 'META-INF/manifest.xml', data: manifest },
    { name: 'content.xml', data: content },
    { name: 'styles.xml', data: styles },
    { name: 'meta.xml', data: meta },
  ]);
}

/* --------------------------------- EPUB ---------------------------------- */

const epubHtml = (blocks: Block[]) =>
  blocks
    .map((block) => {
      if (block.kind === 'rule') return '<hr/>';
      const inner = block.runs
        .map((run) => {
          let text = escapeHtml(run.text).replace(/\n/g, '<br/>');
          if (run.underline) text = `<u>${text}</u>`;
          if (run.italic) text = `<em>${text}</em>`;
          if (run.bold) text = `<strong>${text}</strong>`;
          return text;
        })
        .join('');
      switch (block.kind) {
        case 'h1':
          return `<h1>${inner}</h1>`;
        case 'h2':
          return `<h2>${inner}</h2>`;
        case 'h3':
          return `<h3>${inner}</h3>`;
        case 'quote':
          return `<blockquote><p>${inner}</p></blockquote>`;
        case 'code':
          return `<pre><code>${inner}</code></pre>`;
        default:
          return `<p>${inner || '&#160;'}</p>`;
      }
    })
    .join('\n');

export function docToEpub(doc: Doc, title: string): Blob {
  const body = epubHtml(docBlocks(doc));
  const container = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`;
  const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bookid">yuga-${Date.now()}</dc:identifier><dc:title>${escapeHtml(
    title,
  )}</dc:title><dc:language>de</dc:language><meta property="dcterms:modified">${new Date()
    .toISOString()
    .replace(/\.\d+Z$/, 'Z')}</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="content" href="content.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="content"/></spine></package>`;
  const xhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="de" lang="de"><head><meta charset="utf-8"/><title>${escapeHtml(
    title,
  )}</title><style>body{font-family:serif;line-height:1.5;margin:1.5em;}h1,h2,h3{line-height:1.2;}blockquote{border-left:2px solid #999;margin:1em 0;padding-left:.8em;font-style:italic;}pre{white-space:pre-wrap;}</style></head><body>${body}</body></html>`;
  const nav = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="de" lang="de"><head><meta charset="utf-8"/><title>${escapeHtml(
    title,
  )}</title></head><body><nav epub:type="toc"><h1>${escapeHtml(
    title,
  )}</h1><ol><li><a href="content.xhtml">${escapeHtml(title)}</a></li></ol></nav></body></html>`;
  return zip([
    { name: 'mimetype', data: 'application/epub+zip' },
    { name: 'META-INF/container.xml', data: container },
    { name: 'OEBPS/content.opf', data: opf },
    { name: 'OEBPS/nav.xhtml', data: nav },
    { name: 'OEBPS/content.xhtml', data: xhtml },
  ]);
}

/* ---------------------------------- PDF ---------------------------------- */

/** WinAnsi-safe string for the PDF text operators. */
const pdfText = (text: string) =>
  text
    .replace(/[\\()]/g, (char) => `\\${char}`)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2022]/g, '-')
    .replace(/[^\x20-\x7e]/g, '?');

const widthOf = (text: string, size: number) => text.length * size * 0.5;

function wrapLine(text: string, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (widthOf(next, size) > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  lines.push(line);
  return lines;
}

export function docToPdf(doc: Doc, title: string): Blob {
  const metrics = pageMetrics(doc.pageSetup ?? DEFAULT_PAGE_SETUP);
  const pageW = Math.round(metrics.width * 0.75);
  const pageH = Math.round(metrics.height * 0.75);
  const margin = Math.round(metrics.padX * 0.75) || 56;
  const maxWidth = pageW - margin * 2;

  const lines: { text: string; size: number; bold: boolean; gap: number }[] = [];
  for (const block of docBlocks(doc)) {
    if (block.kind === 'rule') {
      lines.push({ text: '_______________________________', size: 11, bold: false, gap: 18 });
      continue;
    }
    const size = block.kind === 'h1' ? 24 : block.kind === 'h2' ? 18 : block.kind === 'h3' ? 14 : 11;
    const text = textOf(block.runs);
    const prefix = block.kind === 'item' ? '- ' : '';
    for (const line of wrapLine(prefix + text, size, maxWidth)) {
      lines.push({ text: line, size, bold: block.kind.startsWith('h'), gap: size * 0.55 });
    }
    lines.push({ text: '', size, bold: false, gap: size * 0.5 });
  }

  const pages: string[] = [];
  let stream = '';
  let y = pageH - margin;
  for (const line of lines) {
    if (y < margin + line.size) {
      pages.push(stream);
      stream = '';
      y = pageH - margin;
    }
    if (line.text) {
      stream += `BT /${line.bold ? 'F2' : 'F1'} ${line.size} Tf 1 0 0 1 ${margin} ${Math.round(
        y,
      )} Tm (${pdfText(line.text)}) Tj ET\n`;
    }
    y -= line.size * 1.35 + line.gap;
  }
  pages.push(stream);

  const objects: string[] = [];
  const add = (body: string) => {
    objects.push(body);
    return objects.length;
  };

  const catalogId = add('');
  const pagesId = add('');
  const fontRegular = add(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  );
  const fontBold = add(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  );
  const pageIds: number[] = [];
  for (const content of pages) {
    const streamId = add(
      `<< /Length ${content.length} >>\nstream\n${content}endstream`,
    );
    pageIds.push(
      add(
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R >> >> /Contents ${streamId} 0 R >>`,
      ),
    );
  }
  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds
    .map((id) => `${id} 0 R`)
    .join(' ')}] >>`;

  const infoId = add(
    `<< /Title (${pdfText(title)}) /Producer (Yuga) /CreationDate (D:${new Date()
      .toISOString()
      .slice(0, 19)
      .replace(/[-:T]/g, '')}) >>`,
  );

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach((offset) => {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R /Info ${infoId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return new Blob([pdf], { type: 'application/pdf' });
}
