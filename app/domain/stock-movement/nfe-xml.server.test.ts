import { describe, expect, it } from 'vitest';
import { MAX_NFE_BYTES, parseNfeXml } from './nfe-xml.server';
import { invoiceKey, nfeXml } from './__fixtures__/nfe';
import { preservesLineDates, resolveBatchImportDate } from './stock-import-date-policy';

const parse = (xml: string) => parseNfeXml(Buffer.from(xml));
describe('NF-e XML from Gmail', () => {
  it('reads namespace, supplier, fiscal key, dates, commercial units and net costs', () => {
    const result = parse(nfeXml);
    expect(result).toMatchObject({ invoiceKey, invoiceNumber: '42', supplierName: 'Fornecedor & Filhos', supplierCnpj: '12345678000190', freightAmount: 3.5 });
    expect(result.movementAt.toISOString()).toBe('2026-12-20T13:30:00.000Z');
    expect(result.lines[0]).toMatchObject({ ingredientName: 'Farinha', qtyEntry: 10, unitEntry: 'KG', costAmount: 4.5, costTotalAmount: 45, rawData: { invoiceKey, productCode: '001' } });
  });
  it.each([
    ['unauthorized', '<cStat>100</cStat>', '<cStat>101</cStat>'],
    ['test environment', '<tpAmb>1</tpAmb>', '<tpAmb>2</tpAmb>'],
    ['returns', '<finNFe>1</finNFe>', '<finNFe>4</finNFe>'],
    ['supplier incoming invoice', '<tpNF>1</tpNF>', '<tpNF>0</tpNF>'],
    ['zero quantity', '<qCom>10.0000</qCom>', '<qCom>0</qCom>'],
    ['invalid cost', '<vProd>50.00</vProd>', '<vProd>NaN</vProd>'],
    ['excess discount', '<vDesc>5.00</vDesc>', '<vDesc>100</vDesc>'],
    ['invalid date', '2026-12-20T10:30:00-03:00', 'invalid'],
    ['wrong key', `<chNFe>${invoiceKey}</chNFe>`, '<chNFe>123</chNFe>'],
    ['missing product', '<xProd>Farinha</xProd>', '<xProd></xProd>'],
  ])('rejects %s', (_, from, to) => expect(() => parse(nfeXml.replace(from, to))).toThrow());
  it('rejects malformed XML, DTD, empty files and oversized payloads', () => {
    for (const xml of ['<broken>', '<!DOCTYPE x [<!ENTITY a SYSTEM "file:///etc/passwd">]><x/>', '']) expect(() => parse(xml)).toThrow();
    expect(() => parseNfeXml(Buffer.alloc(MAX_NFE_BYTES + 1))).toThrow('5 MB');
  });
  it('preserves the original fiscal date during the final stock import', () => {
    const batch = { sourceType: 'gmail_xml', worksheetName: 'gmail-nfe' };
    expect(preservesLineDates(batch)).toBe(true);
    expect(resolveBatchImportDate(batch, new Date())).toBeNull();
  });
});
