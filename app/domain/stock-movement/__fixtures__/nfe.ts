// Synthetic invoice for parser and integration tests; no customer data.
export const invoiceKey = '35261212345678000190550010000000421000000420';
export const nfeXml = `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">
  <NFe><infNFe Id="NFe${invoiceKey}" versao="4.00">
    <ide><mod>55</mod><tpAmb>1</tpAmb><tpNF>1</tpNF><finNFe>1</finNFe><nNF>42</nNF><dhEmi>2026-12-20T10:30:00-03:00</dhEmi></ide>
    <emit><CNPJ>12345678000190</CNPJ><xNome>Fornecedor &amp; Filhos</xNome></emit>
    <det nItem="1"><prod><cProd>001</cProd><xProd>Farinha</xProd><uCom>KG</uCom><qCom>10.0000</qCom><vUnCom>5.0000</vUnCom><vProd>50.00</vProd><vDesc>5.00</vDesc></prod></det>
    <total><ICMSTot><vFrete>3.50</vFrete></ICMSTot></total>
  </infNFe></NFe>
  <protNFe><infProt><chNFe>${invoiceKey}</chNFe><cStat>100</cStat></infProt></protNFe>
</nfeProc>`;
