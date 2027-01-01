import { SaxesParser } from 'saxes';

export const MAX_NFE_BYTES = 5 * 1024 * 1024;
type Element = { name: string; attributes: Record<string, string>; text: string; children: Element[] };

export function parseNfeXml(buffer: Buffer) {
  if (!buffer.length || buffer.length > MAX_NFE_BYTES) throw new Error('O XML deve ter até 5 MB.');
  const xml = buffer.toString('utf8');
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('XML com DTD ou entidades externas não é aceito.');
  const stack: Element[] = [];
  let root: Element | undefined;
  let count = 0;
  const parser = new SaxesParser({ xmlns: true });
  parser.on('opentag', tag => {
    if (++count > 50000 || stack.length > 64) throw new Error('XML excede os limites de processamento.');
    const element: Element = {
      name: tag.local,
      attributes: Object.fromEntries(Object.values(tag.attributes).map(attr => [attr.local, attr.value])),
      text: '', children: [],
    };
    if (stack.length) stack[stack.length - 1].children.push(element);
    else root = element;
    stack.push(element);
  });
  parser.on('text', text => { if (stack.length) stack[stack.length - 1].text += text; });
  parser.on('cdata', text => { if (stack.length) stack[stack.length - 1].text += text; });
  parser.on('closetag', () => { stack.pop(); });
  try { parser.write(xml).close(); } catch { throw new Error('XML de NF-e inválido ou excede os limites de processamento.'); }
  const child = (node: Element | undefined, name: string) => node?.children.find(item => item.name === name);
  const text = (node: Element | undefined, name: string) => child(node, name)?.text.trim() || '';
  const nfe = root?.name === 'nfeProc' ? child(root, 'NFe') : undefined;
  const info = child(nfe, 'infNFe');
  const protocol = child(child(root, 'protNFe'), 'infProt');
  const invoiceKey = info?.attributes.Id?.replace(/^NFe/, '') || '';
  if (!info || !/^\d{44}$/.test(invoiceKey) || text(protocol, 'chNFe') !== invoiceKey || text(protocol, 'cStat') !== '100') {
    throw new Error('Envie o XML processado de uma NF-e autorizada (nfeProc com protocolo de autorização).');
  }
  const ide = child(info, 'ide');
  if (text(ide, 'mod') !== '55' || text(ide, 'tpAmb') !== '1' || text(ide, 'tpNF') !== '1' || text(ide, 'finNFe') !== '1') {
    throw new Error('Aceitamos NF-e modelo 55 de venda normal em produção. Devoluções, ajustes e homologação precisam de revisão manual.');
  }
  const movementAt = new Date(text(ide, 'dhEmi') || text(ide, 'dEmi'));
  const invoiceNumber = text(ide, 'nNF');
  const emit = child(info, 'emit');
  const supplierName = text(emit, 'xNome');
  const supplierCnpj = text(emit, 'CNPJ');
  if (!invoiceNumber || !supplierName || !/^\d{14}$/.test(supplierCnpj) || Number.isNaN(movementAt.getTime())) {
    throw new Error('NF-e sem número, fornecedor, CNPJ ou data válidos.');
  }
  const number = (node: Element | undefined, name: string, positive = false) => {
    const raw = text(node, name);
    const value = raw ? Number(raw) : NaN;
    if (!Number.isFinite(value) || value < 0 || (positive && value <= 0)) throw new Error(`NF-e com ${name} inválido.`);
    return value;
  };
  const lines = info.children.filter(item => item.name === 'det').map((det, index) => {
    const prod = child(det, 'prod');
    const ingredientName = text(prod, 'xProd');
    const unitEntry = text(prod, 'uCom');
    if (!ingredientName || !unitEntry) throw new Error('NF-e com produto ou unidade ausente.');
    const qtyEntry = number(prod, 'qCom', true);
    const gross = number(prod, 'vProd');
    const discount = text(prod, 'vDesc') ? number(prod, 'vDesc') : 0;
    if (discount > gross) throw new Error('Desconto da NF-e maior que o valor do produto.');
    const costTotalAmount = gross - discount;
    return {
      rowNumber: index + 1, ingredientName, unitEntry, qtyEntry,
      costAmount: costTotalAmount / qtyEntry, costTotalAmount,
      identification: `NF-e ${invoiceKey}`, motivo: 'Entrada por NF-e (Gmail)',
      rawData: { source: 'gmail', invoiceKey, productCode: text(prod, 'cProd'), invoiceItem: det.attributes.nItem, gross, discount },
    };
  });
  if (!lines.length || lines.length > 2000) throw new Error('NF-e sem produtos ou com mais de 2.000 itens.');
  const totals = child(child(info, 'total'), 'ICMSTot');
  const freightAmount = text(totals, 'vFrete') ? number(totals, 'vFrete') : 0;
  return { invoiceKey, invoiceNumber, supplierName, supplierCnpj, movementAt, freightAmount, lines };
}
