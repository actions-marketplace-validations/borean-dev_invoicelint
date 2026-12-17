export interface Rule {
  id: string
  standard: 'EN 16931' | 'Peppol BIS Billing 3.0' | 'UBL 2.1' | 'XML'
  severity: 'fatal' | 'warning'
  title: string
  explanation: string
  xpath: string
  brokenXmlExample: string
  fixedXmlExample: string
  hint: string
}
export const customization = 'urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0'
export const profile = 'urn:fdc:peppol.eu:2017:poacc:billing:01:1.0'
export const seller = 'cac:AccountingSupplierParty/cac:Party'
export const buyer = 'cac:AccountingCustomerParty/cac:Party'
export const line = 'cac:InvoiceLine'
export const totals = 'cac:LegalMonetaryTotal'
export const subtotal = 'cac:TaxTotal/cac:TaxSubtotal'
export const itemTax = 'cac:Item/cac:ClassifiedTaxCategory'
export const taxId =
  '<cac:PartyTaxScheme><cbc:CompanyID>BE0123456749</cbc:CompanyID><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>'
export const category = (code: string, rate: string, tag = 'TaxCategory') =>
  `<cac:${tag}><cbc:ID>${code}</cbc:ID><cbc:Percent>${rate}</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:${tag}>`
export const exampleLine = `<cac:InvoiceLine>
    <cbc:ID>1</cbc:ID>
    <cbc:InvoicedQuantity unitCode="C62">2</cbc:InvoicedQuantity>
    <cbc:LineExtensionAmount currencyID="EUR">100.00</cbc:LineExtensionAmount>
    <cac:Item>
      <cbc:Name>Design review</cbc:Name>
      ${category('S', '20', 'ClassifiedTaxCategory')}
    </cac:Item>
    <cac:Price><cbc:PriceAmount currencyID="EUR">50.00</cbc:PriceAmount></cac:Price>
  </cac:InvoiceLine>`
export const rules: Rule[] = []
const P = 'PEPPOL-EN16931-R'
function add(
  id: string,
  title: string,
  path: string,
  explanation: string,
  broken: string,
  fixed: string,
  hint: string,
) {
  const standard = id.startsWith(P)
    ? 'Peppol BIS Billing 3.0'
    : id.startsWith('BR-')
      ? 'EN 16931'
      : id === 'XML'
        ? 'XML'
        : 'UBL 2.1'
  rules.push({
    id,
    title,
    standard,
    severity: 'fatal',
    explanation,
    xpath: path.startsWith('/') ? path : '/ubl:Invoice/' + path,
    brokenXmlExample: broken,
    fixedXmlExample: fixed,
    hint,
  })
}
function field(id: string, title: string, path: string, value: string, why: string, bad = '', attr = '') {
  const name = path.split('/').at(-1)!
  add(
    id,
    title,
    path,
    why,
    `<${name}${attr}>${bad}</${name}>`,
    `<${name}${attr}>${value}</${name}>`,
    `Set ${name} to ${value} or the appropriate ${title.toLowerCase()} for this transaction.`,
  )
}
const eur = ' currencyID="EUR"'
add(
  'XML',
  'Well-formed XML',
  '/',
  'The document must be well-formed, namespace-aware XML without a DTD.',
  '<Invoice></Bill>',
  '<Invoice></Invoice>',
  'Repair the indicated XML syntax before checking business rules.',
)
add(
  'UBL-ROOT',
  'UBL invoice or credit note',
  '/*',
  'The document element must use the UBL Invoice-2 or CreditNote-2 namespace.',
  '<Invoice/>',
  '<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"/>',
  'Use the UBL namespace matching the root name.',
)
add(
  'UBL-CARDINALITY',
  'Duplicate singleton',
  '/ubl:Invoice/*',
  'A single-valued UBL field cannot have multiple competing values.',
  '<cbc:ID>1</cbc:ID><cbc:ID>2</cbc:ID>',
  '<cbc:ID>1</cbc:ID>',
  'Keep one authoritative value at this path.',
)
add(
  'UBL-DECIMAL',
  'Decimal syntax and precision',
  '//cbc:*',
  'Use decimal notation without exponents. Totals, adjustments and line amounts take up to two fractional digits. Prices, quantities and rates support up to 18.',
  '<cbc:Amount currencyID="EUR">1,234.56</cbc:Amount>',
  '<cbc:Amount currencyID="EUR">1234.56</cbc:Amount>',
  'Remove grouping separators and use a decimal point. Limit input to 64 characters.',
)
add(
  'UBL-ADJUSTMENT',
  'Adjustment direction',
  '//cac:AllowanceCharge/cbc:ChargeIndicator',
  'Each allowance or charge must specify its direction.',
  '<cbc:ChargeIndicator>yes</cbc:ChargeIndicator>',
  '<cbc:ChargeIndicator>true</cbc:ChargeIndicator>',
  'Use true for a charge or false for an allowance.',
)
field(
  'BR-01',
  'Specification identifier',
  'cbc:CustomizationID',
  customization,
  'Identify the specification used to interpret the invoice (BT-24).',
)
field(
  'BR-02',
  'Invoice number',
  'cbc:ID',
  'INV-1042',
  'Assign a non-empty document identifier (BT-1), distinct from line identifiers.',
)
field(
  'BR-03',
  'Issue date',
  'cbc:IssueDate',
  '2026-03-01',
  'BT-2 must be a real calendar date in YYYY-MM-DD form.',
  '2026-02-30',
)
field(
  'BR-04',
  'Document type',
  'cbc:InvoiceTypeCode',
  '380',
  'Choose a supported UNCL1001 code for the document, e.g. 380 for an Invoice or 381 for a CreditNote.',
  '999',
)
field(
  'BR-05',
  'Invoice currency',
  'cbc:DocumentCurrencyCode',
  'EUR',
  'Use an uppercase ISO 4217 currency code for BT-5.',
  'EU',
)
for (const [party, label, name, address, country, endpoint, id] of [
  [seller, 'Seller', '06', '08', '09', '020', '0123456749'],
  [buyer, 'Buyer', '07', '10', '11', '010', '0765432146'],
]) {
  field(
    'BR-' + name,
    label + ' name',
    party + '/cac:PartyLegalEntity/cbc:RegistrationName',
    label + ' Ltd',
    `Supply the registered name of the ${label.toLowerCase()}, not just a trading name.`,
  )
  const postal = party + '/cac:PostalAddress'
  add(
    'BR-' + address,
    label + ' postal address',
    postal,
    `Provide a postal address for the ${label.toLowerCase()}.`,
    '<cac:Party/>',
    '<cac:PostalAddress><cac:Country><cbc:IdentificationCode>BE</cbc:IdentificationCode></cac:Country></cac:PostalAddress>',
    'Insert PostalAddress under Party, including Country.',
  )
  field(
    'BR-' + country,
    label + ' country',
    postal + '/cac:Country/cbc:IdentificationCode',
    'BE',
    'Identify the postal country using ISO 3166-1 alpha-2.',
    'BEL',
  )
  add(
    P + endpoint,
    label + ' electronic address',
    party + '/cbc:EndpointID',
    `Routing requires a ${label.toLowerCase()} endpoint and its identification scheme.`,
    `<cbc:EndpointID>${id}</cbc:EndpointID>`,
    `<cbc:EndpointID schemeID="0208">${id}</cbc:EndpointID>`,
    'Supply the registered participant identifier and its EAS schemeID.',
  )
}
for (const [id, tag, title, value] of [
  ['12', 'LineExtensionAmount', 'Sum of line net amounts', '100.00'],
  ['13', 'TaxExclusiveAmount', 'Invoice total before VAT', '100.00'],
  ['14', 'TaxInclusiveAmount', 'Invoice total with VAT', '120.00'],
  ['15', 'PayableAmount', 'Amount due', '120.00'],
])
  field(
    'BR-' + id,
    title,
    totals + '/cbc:' + tag,
    value,
    `${title} is mandatory under LegalMonetaryTotal, even when zero.`,
    '',
    eur,
  )
add(
  'BR-16',
  'At least one invoice line',
  line,
  'A document needs at least one itemised line.',
  '<Invoice/>',
  exampleLine,
  'Add InvoiceLine or CreditNoteLine for each billed item.',
)
field('BR-21', 'Line identifier', line + '/cbc:ID', '1', 'Identify each line within its invoice.')
field(
  'BR-22',
  'Invoiced quantity',
  line + '/cbc:InvoicedQuantity',
  '2',
  'Supply the billed quantity as a decimal.',
  '',
  ' unitCode="C62"',
)
add(
  'BR-23',
  'Quantity unit',
  line + '/cbc:InvoicedQuantity/@unitCode',
  'State the unit in which the quantity was measured.',
  '<cbc:InvoicedQuantity>2</cbc:InvoicedQuantity>',
  '<cbc:InvoicedQuantity unitCode="C62">2</cbc:InvoicedQuantity>',
  'Add unitCode, e.g. C62 for individual units.',
)
field(
  'BR-24',
  'Line net amount',
  line + '/cbc:LineExtensionAmount',
  '100.00',
  'Each line needs a net amount excluding VAT and including line adjustments.',
  '',
  eur,
)
field(
  'BR-25',
  'Item name',
  line + '/cac:Item/cbc:Name',
  'Design review',
  'Name the supplied item or service, even when a description is present.',
)
field(
  'BR-26',
  'Item net price',
  line + '/cac:Price/cbc:PriceAmount',
  '50.00',
  'Supply the price after price discounts, before VAT.',
  '',
  eur,
)
field(
  'BR-27',
  'Non-negative net price',
  line + '/cac:Price/cbc:PriceAmount',
  '50.00',
  'The item net price cannot be negative. Represent returns using quantity or credit notes.',
  '-50.00',
  eur,
)
for (const [id, tag, what] of [
  ['31', 'Amount', 'allowance amount'],
  ['32', 'TaxCategory/cbc:ID', 'allowance VAT category'],
  ['36', 'Amount', 'charge amount'],
  ['37', 'TaxCategory/cbc:ID', 'charge VAT category'],
]) {
  const amount = tag === 'Amount'
  field(
    'BR-' + id,
    'Document ' + what,
    `cac:AllowanceCharge[cbc:ChargeIndicator='${id > '35'}']/` + (amount ? 'cbc:' : 'cac:') + tag,
    amount ? '5.00' : 'S',
    `Specify the ${what} on each applicable document adjustment.`,
    '',
    amount ? eur : '',
  )
}
for (const [id, tag, title, value] of [
  ['45', 'cbc:TaxableAmount', 'Taxable amount', '100.00'],
  ['46', 'cbc:TaxAmount', 'Category VAT amount', '20.00'],
  ['47', 'cac:TaxCategory/cbc:ID', 'VAT category code', 'S'],
  ['48', 'cac:TaxCategory/cbc:Percent', 'VAT category rate', '20'],
]) {
  field(
    'BR-' + id,
    title,
    subtotal + '/' + tag,
    value,
    `Each VAT breakdown needs a ${title.toLowerCase()}${id === '48' ? ' unless outside VAT scope' : ''}.`,
    '',
    tag.endsWith('Amount') ? eur : '',
  )
}
field(
  'BR-CO-04',
  'Item VAT category',
  line + '/' + itemTax + '/cbc:ID',
  'S',
  'Classify each item under the applicable VAT category.',
)
for (const [id, tag, title, formula, result] of [
  [
    '10',
    'LineExtensionAmount',
    'Line sum',
    'Sum the net amounts of all invoice lines. Do not include document adjustments.',
    '100.00',
  ],
  [
    '11',
    'AllowanceTotalAmount',
    'Allowance sum',
    'Sum only document allowances, excluding those already included in individual lines.',
    '5.00',
  ],
  ['12', 'ChargeTotalAmount', 'Charge sum', 'Sum only charges applied at document level.', '5.00'],
  [
    '13',
    'TaxExclusiveAmount',
    'Total without VAT',
    'Subtract total allowances from the line sum and add total charges.',
    '100.00',
  ],
  [
    '14',
    'TaxAmount',
    'VAT total',
    'Add the VAT amounts of the individual VAT breakdowns in invoice currency.',
    '20.00',
  ],
  [
    '15',
    'TaxInclusiveAmount',
    'Total with VAT',
    'Add invoice currency VAT to the total without VAT.',
    '120.00',
  ],
  [
    '16',
    'PayableAmount',
    'Balance due',
    'Subtract prepayments from the VAT-inclusive amount and add payment rounding.',
    '120.00',
  ],
  [
    '17',
    'TaxAmount',
    'VAT calculation',
    'Multiply the taxable amount by the rate divided by 100. Round to cents; this check allows one cent difference.',
    '20.00',
  ],
]) {
  const parent = id === '14' ? 'cac:TaxTotal' : id === '17' ? subtotal : totals
  add(
    'BR-CO-' + id,
    title,
    parent + '/cbc:' + tag,
    formula,
    `<cbc:${tag}${eur}>99.00</cbc:${tag}>`,
    `<cbc:${tag}${eur}>${result}</cbc:${tag}>`,
    `Recalculate ${tag} from the declared inputs and use the expected amount.`,
  )
}
add(
  'BR-CO-25',
  'Payment deadline',
  '/ubl:Invoice/cbc:DueDate | /ubl:Invoice/cac:PaymentTerms/cbc:Note',
  'A positive balance requires a payment due date or payment terms.',
  '<cac:PaymentTerms/>',
  '<cac:PaymentTerms><cbc:Note>Payment within 30 days</cbc:Note></cac:PaymentTerms>',
  'Supply DueDate or the agreed terms in a PaymentTerms Note.',
)
for (const [code, label, rate] of [
  ['S', 'Standard', '20'],
  ['Z', 'Zero', '0'],
  ['E', 'Exempt', '0'],
]) {
  const count = code === 'S' ? 'at least one' : 'exactly one'
  add(
    `BR-${code}-01`,
    label + ' VAT breakdown',
    subtotal + `[cac:TaxCategory/cbc:ID='${code}']`,
    `${label} VAT items or document adjustments require ${count} ${code} breakdown. ${code === 'S' ? 'Use positive rates.' : 'The rate must be zero.'}`,
    `<cac:TaxSubtotal>${category(code, rate === '0' ? '20' : '0')}</cac:TaxSubtotal>`,
    `<cac:TaxSubtotal><cbc:TaxableAmount${eur}>100.00</cbc:TaxableAmount><cbc:TaxAmount${eur}>${rate}.00</cbc:TaxAmount>${category(code, rate)}</cac:TaxSubtotal>`,
    `Group ${code} amounts by rate and supply ${count} matching breakdown.`,
  )
  for (const [i, what] of ['line', 'allowance', 'charge'].entries()) {
    const path =
      i === 0 ? line + '/' + itemTax : `cac:AllowanceCharge[cbc:ChargeIndicator='${i === 2}']/cac:TaxCategory`
    field(
      `BR-${code}-0${5 + i}`,
      `${label} ${what} rate`,
      path + `[cbc:ID='${code}']/cbc:Percent`,
      rate,
      `For VAT code ${code} on a ${what}, Percent must be ${code === 'S' ? 'greater than zero' : 'zero'}.`,
      rate === '0' ? '20' : '0',
    )
    if (code === 'S')
      add(
        `BR-S-0${2 + i}`,
        `Seller registration for standard ${what}s`,
        seller + '/cac:PartyTaxScheme/cbc:CompanyID',
        `A standard-rated ${what} requires seller VAT or tax registration, or a representative VAT identifier.`,
        '<cac:PartyTaxScheme/>',
        taxId,
        'Enter the actual CompanyID under the applicable tax scheme.',
      )
  }
}
add(
  'BR-S-08',
  'Taxable amount by standard rate',
  subtotal + '/cbc:TaxableAmount',
  'Sum line amounts plus document charges minus allowances for the same standard rate only.',
  `<cbc:TaxableAmount${eur}>99.00</cbc:TaxableAmount>`,
  `<cbc:TaxableAmount${eur}>100.00</cbc:TaxableAmount>`,
  'Reconcile the taxable base separately for each rate.',
)
field(
  P + '001',
  'Business process',
  'cbc:ProfileID',
  profile,
  'Identify the Peppol billing business process with ProfileID.',
)
field(
  P + '004',
  'Peppol specification URN',
  'cbc:CustomizationID',
  customization,
  'This validator targets the exact Peppol BIS Billing 3.0 specification identifier.',
  'urn:cen.eu:en16931:2017',
)
add(
  P + '051',
  'Consistent currency',
  '//@currencyID',
  'Amounts must use the invoice currency except for the separate accounting VAT total.',
  '<cbc:Amount currencyID="USD">5.00</cbc:Amount>',
  '<cbc:Amount currencyID="EUR">5.00</cbc:Amount>',
  'Verify the amount, then set currencyID to DocumentCurrencyCode.',
)
add(
  P + '053',
  'Single VAT breakdown group',
  '/ubl:Invoice/cac:TaxTotal[cac:TaxSubtotal]',
  'Exactly one TaxTotal must contain VAT breakdowns.',
  '<cac:TaxTotal/>',
  `<cac:TaxTotal><cbc:TaxAmount${eur}>20.00</cbc:TaxAmount>${rules.find((r) => r.id === 'BR-S-01')!.fixedXmlExample}</cac:TaxTotal>`,
  'Group all invoice currency TaxSubtotal elements inside one TaxTotal.',
)
add(
  P + '120',
  'Line net calculation',
  line + '/cbc:LineExtensionAmount',
  'Multiply quantity by net price divided by base quantity, then add line charges and subtract line allowances. Peppol permits a 0.02 tolerance.',
  `<cbc:LineExtensionAmount${eur}>99.00</cbc:LineExtensionAmount>`,
  `<cbc:LineExtensionAmount${eur}>100.00</cbc:LineExtensionAmount>`,
  'Recompute the extended amount with the supplied price basis, not document adjustments.',
)
field(
  P + '121',
  'Price base quantity',
  line + '/cac:Price/cbc:BaseQuantity',
  '1',
  'A price basis must be strictly positive. Omitting it means one unit.',
  '0',
)
export const byId = new Map(rules.map((r) => [r.id, r]))
