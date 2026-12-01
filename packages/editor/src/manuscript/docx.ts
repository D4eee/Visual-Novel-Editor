/**
 * Word documents for the manuscript: a small .docx writer (stored ZIP, no compression) and a
 * reader that takes the paragraphs' text out of word/document.xml (using the browser's
 * DecompressionStream for deflated entries).
 */
import { parseBlock } from '@vne/core';
import type { MsBlock } from '@vne/core';

/* ------------------------------------------------------------------ ZIP */

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b: Uint8Array): number { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

function zipStore(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, 0, true); h.setUint16(12, 0x21, true); h.setUint32(14, crc, true); h.setUint32(18, f.data.length, true); h.setUint32(22, f.data.length, true);
    h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), name, f.data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
    c.setUint16(12, 0, true); c.setUint16(14, 0x21, true); c.setUint32(16, crc, true); c.setUint32(20, f.data.length, true); c.setUint32(24, f.data.length, true);
    c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), name);
    offset += 30 + name.length + f.data.length;
  }
  const cdSize = central.reduce((s, x) => s + x.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cdSize, true); e.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(e.buffer)];
  const out = new Uint8Array(all.reduce((s, x) => s + x.length, 0));
  let p = 0;
  for (const x of all) { out.set(x, p); p += x.length; }
  return out;
}

async function unzipEntry(buf: ArrayBuffer, wanted: string): Promise<Uint8Array | null> {
  const v = new DataView(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return null;
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  for (let i = 0; i < count; i++) {
    const method = v.getUint16(p + 10, true);
    const comp = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true), extra = v.getUint16(p + 30, true), comment = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(buf, p + 46, nameLen));
    p += 46 + nameLen + extra + comment;
    if (name !== wanted) continue;
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const data = new Uint8Array(buf, start, comp);
    if (method === 0) return data;
    if (method !== 8 || typeof (globalThis as any).DecompressionStream !== 'function') return null;
    const stream = new Blob([data as BlobPart]).stream().pipeThrough(new (globalThis as any).DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  return null;
}

/* ------------------------------------------------------------------ DOCX */

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function run(text: string, opts: { bold?: boolean; italic?: boolean; color?: string } = {}): string {
  // [b]…[/b] and [i]…[/i] markup becomes Word formatting.
  const out: string[] = [];
  let b = !!opts.bold, i = !!opts.italic;
  for (const part of text.split(/(\[\/?[bi]\])/i)) {
    const m = part.match(/^\[(\/?)([bi])\]$/i);
    if (m) { if (m[2].toLowerCase() === 'b') b = !m[1]; else i = !m[1]; continue; }
    const clean = part.replace(/\[\/?(u|color|size|wave|shake|wait|speed)(=[^\]]*)?\]/gi, '');
    if (!clean) continue;
    const rp = `${b ? '<w:b/>' : ''}${i ? '<w:i/>' : ''}${opts.color ? `<w:color w:val="${opts.color}"/>` : ''}`;
    out.push(`<w:r>${rp ? `<w:rPr>${rp}</w:rPr>` : ''}<w:t xml:space="preserve">${esc(clean)}</w:t></w:r>`);
  }
  return out.join('');
}

function para(inner: string, style?: string, indent?: number): string {
  const ppr = `${style ? `<w:pStyle w:val="${style}"/>` : ''}${indent ? `<w:ind w:left="${indent}"/>` : ''}`;
  return `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}${inner}</w:p>`;
}

export function blocksToDocx(blocks: MsBlock[], title: string): Blob {
  const body: string[] = [para(run(title), 'Title')];
  for (const blk of blocks) {
    const p = parseBlock(blk.text);
    switch (p.kind) {
      case 'chapter': body.push(para(run(p.text), 'Heading1')); break;
      case 'scene': body.push(para(run(p.text), 'Heading2')); break;
      case 'line': body.push(para(run(`${p.speaker}${p.portrait ? ` (${p.portrait})` : ''}: `, { bold: true }) + run(p.text))); break;
      case 'narration': body.push(para(run(p.text))); break;
      case 'choice': body.push(para(run(`▸ ${p.text}${p.target ? `  → ${p.target}` : ''}`), undefined, 360)); break;
      case 'jump': body.push(para(run(`→ ${p.text}`, { color: '666666' }))); break;
      case 'aside': body.push(para(run(`（${p.text}）`, { italic: true, color: '666666' }))); break;
      case 'note': body.push(para(run(`// ${p.text}`, { italic: true, color: '999999' }))); break;
      case 'direction': body.push(para(run(p.text, { color: '666666' }))); break;
      default: body.push(para(''));
    }
  }
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia" w:eastAsia="Songti SC"/><w:sz w:val="23"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="320" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:pPr><w:spacing w:after="360"/></w:pPr><w:rPr><w:b/><w:sz w:val="40"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:pPr><w:keepNext/><w:spacing w:before="360" w:after="160"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style>
</w:styles>`;
  const enc = new TextEncoder();
  const zip = zipStore([
    { name: '[Content_Types].xml', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>') },
    { name: '_rels/.rels', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>') },
    { name: 'word/_rels/document.xml.rels', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>') },
    { name: 'word/document.xml', data: enc.encode(doc) },
    { name: 'word/styles.xml', data: enc.encode(styles) },
  ]);
  return new Blob([zip as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

/** The text of a .docx: one line per paragraph; Word headings become "#" and "##". */
export async function docxToText(buf: ArrayBuffer): Promise<string | null> {
  const xml = await unzipEntry(buf, 'word/document.xml');
  if (!xml) return null;
  const s = new TextDecoder().decode(xml);
  const out: string[] = [];
  const paras = s.match(/<w:p[ >][\s\S]*?<\/w:p>|<w:p\/>/g) || [];
  for (const p of paras) {
    const style = (p.match(/<w:pStyle w:val="([^"]+)"/) || [])[1] || '';
    let text = '';
    for (const m of p.matchAll(/<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>/g)) text += m[1] !== undefined ? m[1] : m[0] === '<w:tab/>' ? '\t' : '\\n';
    text = text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
    if (/^title$/i.test(style)) continue; // the document title (the project name on export)
    if (/^(Heading1|heading1|1)$/i.test(style) && text.trim()) text = `# ${text.trim()}`;
    else if (/^(Heading2|heading2|2)$/i.test(style) && text.trim()) text = `## ${text.trim()}`;
    else if (/^▸\s*/.test(text)) text = text.replace(/^▸\s*/, '* ').replace(/\s+→\s+/, ' -> ');
    out.push(text);
  }
  return out.join('\n');
}
