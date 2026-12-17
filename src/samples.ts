import { aggregate, basic, invoice } from './engine/xml'
import { category, customization, exampleLine, profile, taxId } from './engine/rules'

const party = (seller: boolean) => {
  const role = seller ? 'Supplier' : 'Customer'
  return `<cac:Accounting${role}Party>
    <cac:Party>
      <cbc:EndpointID schemeID="0208">${seller ? '0123456749' : '0765432146'}</cbc:EndpointID>
      <cac:PostalAddress>
        <cbc:StreetName>${seller ? 'Rue Verte 72' : 'Rue Haute 16'}</cbc:StreetName>
        <cbc:CityName>Brussels</cbc:CityName>
        <cbc:PostalZone>1000</cbc:PostalZone>
        <cac:Country><cbc:IdentificationCode>BE</cbc:IdentificationCode></cac:Country>
      </cac:PostalAddress>${seller ? '\n      ' + taxId : ''}
      <cac:PartyLegalEntity><cbc:RegistrationName>${seller ? 'Atlas Studio' : 'Pine Press'}</cbc:RegistrationName></cac:PartyLegalEntity>
    </cac:Party>
  </cac:Accounting${role}Party>`
}
export const valid = `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="${invoice}"
  xmlns:cac="${aggregate}"
  xmlns:cbc="${basic}">
  <cbc:CustomizationID>${customization}</cbc:CustomizationID>
  <cbc:ProfileID>${profile}</cbc:ProfileID>
  <cbc:ID>INV-1042</cbc:ID>
  <cbc:IssueDate>2026-03-01</cbc:IssueDate>
  <cbc:DueDate>2026-03-31</cbc:DueDate>
  <cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>
  <cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode>
  <cbc:BuyerReference>PO-042</cbc:BuyerReference>
  ${party(true)}
  ${party(false)}
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="EUR">20.00</cbc:TaxAmount>
    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="EUR">100.00</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="EUR">20.00</cbc:TaxAmount>
      ${category('S', '20')}
    </cac:TaxSubtotal>
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="EUR">100.00</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="EUR">100.00</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="EUR">120.00</cbc:TaxInclusiveAmount>
    <cbc:PayableAmount currencyID="EUR">120.00</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>
  ${exampleLine}
</Invoice>`
export const math = valid.replace(
  'LineExtensionAmount currencyID="EUR">100.00',
  'LineExtensionAmount currencyID="EUR">99.00',
)
export const endpoints = valid
  .split('\n')
  .filter((l) => !l.includes('<cbc:EndpointID'))
  .join('\n')

// Reproduce a selected rule against an editable document, not a disconnected snippet.
export function demonstration(id: string) {
  const change: Record<string, [string, string]> = {
    XML: ['</Invoice>', '</Bill>'],
    'UBL-ROOT': [invoice, 'urn:wrong'],
    'UBL-CARDINALITY': ['<cbc:ID>', '<cbc:ID>2</cbc:ID><cbc:ID>'],
    'UBL-DECIMAL': ['100.00', '1e2'],
    'BR-01': [customization, ''],
    'BR-02': ['INV-1042', ''],
    'BR-03': ['2026-03-01', '2026-02-30'],
    'BR-04': ['380', '999'],
    'BR-05': ['>EUR<', '>ZZZ<'],
    'BR-06': ['Atlas Studio', ''],
    'BR-07': ['Pine Press', ''],
    'BR-09': ['>BE<', '>ZZ<'],
    'BR-16': [exampleLine, ''],
    'BR-21': ['>1</cbc:ID>', '></cbc:ID>'],
    'BR-22': ['>2<', '><'],
    'BR-23': [' unitCode="C62"', ''],
    'BR-25': ['Design review', ''],
    'BR-26': ['50.00', ''],
    'BR-27': ['50.00', '-50.00'],
    'BR-45': ['100.00', ''],
    'BR-46': ['20.00</cbc:TaxAmount>\n      <cac:TaxCategory>', '</cbc:TaxAmount>\n      <cac:TaxCategory>'],
    'BR-47': ['>S<', '><'],
    'BR-48': ['>20<', '><'],
    'BR-CO-04': [category('S', '20', 'ClassifiedTaxCategory'), ''],
    'BR-CO-14': ['20.00', '19.00'],
    'BR-CO-17': ['>20<', '>21<'],
    'BR-CO-25': ['2026-03-31', ''],
    'BR-S-01': ['>S<', '>Z<'],
    'BR-S-02': [taxId, ''],
    'BR-S-05': [category('S', '20', 'ClassifiedTaxCategory'), category('S', '0', 'ClassifiedTaxCategory')],
    'BR-S-08': ['100.00', '99.00'],
    'PEPPOL-EN16931-R001': [profile, ''],
    'PEPPOL-EN16931-R004': [customization, 'urn:other'],
    'PEPPOL-EN16931-R010': ['0765432146', ''],
    'PEPPOL-EN16931-R020': ['0123456749', ''],
    'PEPPOL-EN16931-R051': ['currencyID="EUR"', 'currencyID="USD"'],
    'PEPPOL-EN16931-R120': ['50.00', '49.00'],
    'PEPPOL-EN16931-R121': ['</cac:Price>', '<cbc:BaseQuantity>0</cbc:BaseQuantity></cac:Price>'],
  }
  if (Object.hasOwn(change, id)) return valid.replace(...change[id])
  if (id === 'BR-08' || id === 'BR-10' || id === 'BR-11') {
    const p = party(id === 'BR-08')
    return valid.replace(
      p,
      id === 'BR-11' ? p.replace('>BE<', '>ZZ<') : p.replaceAll('PostalAddress', 'DeliveryAddress'),
    )
  }
  if (id === 'BR-24') return valid.replace(exampleLine, exampleLine.replace('100.00', ''))
  if (id === 'PEPPOL-EN16931-R053') return valid.replaceAll('cac:TaxSubtotal', 'cac:Other')
  const totalTag: Record<string, string> = {
    'BR-12': 'LineExtension',
    'BR-13': 'TaxExclusive',
    'BR-14': 'TaxInclusive',
    'BR-15': 'Payable',
    'BR-CO-10': 'LineExtension',
    'BR-CO-13': 'TaxExclusive',
    'BR-CO-15': 'TaxInclusive',
    'BR-CO-16': 'Payable',
  }
  if (Object.hasOwn(totalTag, id)) {
    const start = `<cbc:${totalTag[id]}Amount currencyID="EUR">`
    const value = ['TaxInclusive', 'Payable'].includes(totalTag[id]) ? '120.00' : '100.00'
    return valid.replace(start + value, start + (id.includes('CO') ? '99.00' : ''))
  }
  const code = id.startsWith('BR-Z-') ? 'Z' : id.startsWith('BR-E-') ? 'E' : 'S'
  if (code !== 'S' && (id.endsWith('01') || id.endsWith('05'))) return valid.replaceAll('>S<', `>${code}<`)
  const charge = ['BR-36', 'BR-37', 'BR-CO-12', 'BR-S-04'].includes(id) || id.endsWith('07')
  const adj = `<cac:AllowanceCharge><cbc:ChargeIndicator>${id === 'UBL-ADJUSTMENT' ? 'yes' : charge}</cbc:ChargeIndicator>${['BR-31', 'BR-36'].includes(id) ? '' : '<cbc:Amount currencyID="EUR">5.00</cbc:Amount>'}${['BR-32', 'BR-37'].includes(id) ? '' : category(code, code === 'S' ? '0' : '20')}</cac:AllowanceCharge>`
  return valid.replace(taxId, '').replace('<cac:TaxTotal>', adj + '\n  <cac:TaxTotal>')
}
