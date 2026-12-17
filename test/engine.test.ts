import { expect, test } from 'bun:test'
import { rules, validate } from '../src/engine'
import { category, exampleLine } from '../src/engine/rules'
import { valid, math, endpoints, demonstration } from '../src/samples'

test('the Peppol example passes, including with rebound prefixes, comments and CDATA', () => {
  expect(validate(valid).issues).toEqual([])
  const renamed = valid
    .replaceAll('cbc:', 'basic:')
    .replace('xmlns:cbc=', 'xmlns:basic=')
    .replace('INV-1042', '<!-- ref --><![CDATA[a < b]]>&amp;')
  expect(validate(renamed).valid).toBe(true)
})

test('points at the declared total, not another amount with the same name', () => {
  const issue = validate(math).issues.find((i) => i.id === 'BR-CO-10')
  expect(issue).toMatchObject({
    line: math.split('\n').findIndex((s) => s.includes('99.00')) + 1,
    column: 5,
    xpath: '/ubl:Invoice/cac:LegalMonetaryTotal/cbc:LineExtensionAmount',
    actual: '99.00',
    expected: '100.00',
    fix: '<cbc:LineExtensionAmount currencyID="EUR">100.00</cbc:LineExtensionAmount>',
  })
})

test('missing endpoints attach to each party', () => {
  expect(
    validate(endpoints)
      .issues.map((i) => i.id)
      .sort(),
  ).toEqual(['PEPPOL-EN16931-R010', 'PEPPOL-EN16931-R020'])
})

for (const rule of rules)
  test(`live example triggers ${rule.id}`, () => {
    const issues = validate(demonstration(rule.id)).issues
    expect(issues.find((i) => i.id === rule.id)).toMatchObject({
      line: expect.any(Number),
      column: expect.any(Number),
      fix: expect.stringContaining('<'),
    })
  })

test('malformed input and unbound prefixes fail at the parser; entity declarations are forbidden', () => {
  expect(validate('<?xml version="1.0"?>\n<Invoice>\n  <a></b></Invoice>').issues[0]).toMatchObject({
    id: 'XML',
    line: 3,
    column: 9,
  })
  expect(validate('<Invoice>\n<cbc:ID>1</cbc:ID></Invoice>').issues[0]).toMatchObject({ id: 'XML', line: 2 })
  expect(validate('<!DOCTYPE x [<!ENTITY e SYSTEM "file:///abc">]><x>&e;</x>').issues[0]).toMatchObject({
    id: 'XML',
    line: 1,
    column: 1,
    actual: 'DOCTYPE is not allowed',
  })
  for (const input of ['', '<a/><b/>', '<a a="1" a="2"/>', '<a>'.repeat(65), ' '.repeat(2097153)])
    expect(validate(input).issues[0].id).toBe('XML')
})
test('actual attribute offsets and sibling axes survive CRLF, astral characters and multiline tags', () => {
  const second = exampleLine.replace('unitCode="C62"', '\n   unitCode = ""').replace('Design review', '')
  const xml = valid.replace(exampleLine, exampleLine + '\n  ' + second).replaceAll('\n', '\r\n')
  const errors = validate(xml).issues
  expect(errors.find((i) => i.id === 'BR-23')).toMatchObject({
    line: xml.split('\n').findIndex((s) => s.includes('unitCode =')) + 1,
    column: 4,
    xpath: '/ubl:Invoice/cac:InvoiceLine[2]/cbc:InvoicedQuantity/@unitCode',
  })
  expect(errors.find((i) => i.id === 'BR-25')?.xpath).toBe(
    '/ubl:Invoice/cac:InvoiceLine[2]/cac:Item/cbc:Name',
  )
  const renamed = valid.replace('<cbc:IssueDate>2026-03-01', '<!--𐐀--><cbc:IssueDate>2025-02-29')
  expect(validate(renamed).issues[0]).toMatchObject({ id: 'BR-03', line: 8, column: 11 })
  expect(validate(valid.replace('2026-03-01', '2024-02-29')).valid).toBe(true)
})
test('wrong namespace never satisfies a required field', () => {
  const doc = valid.replace('<cbc:ID>INV-1042', '<cbc:ID xmlns:cbc="urn:other">INV-1042')
  expect(validate(doc).issues.map((i) => i.id)).toContain('BR-02')
})
test('credit notes use their own namespace, type, quantity and line names', () => {
  const cn = valid
    .replaceAll('InvoicedQuantity', 'CreditedQuantity')
    .replaceAll('Invoice', 'CreditNote')
    .replace('380', '381')
  expect(validate(cn).issues).toEqual([])
  expect(validate(cn.replace('381', '380')).issues[0].id).toBe('BR-04')
})
test('fractional and very large prices, base quantities and line adjustments stay exact', () => {
  const row = exampleLine
    .replace('>2<', '>0.3<')
    .replace('>50.00<', '>1000.0000000000000001<')
    .replace('</cac:Price>', '<cbc:BaseQuantity>3</cbc:BaseQuantity></cac:Price>')
  expect(validate(valid.replace(exampleLine, row)).issues).toEqual([])
  const big = valid
    .replaceAll('100.00', '9007199254740993.01')
    .replaceAll('120.00', '10808639105689191.61')
    .replaceAll('20.00', '1801439850948198.60')
    .replace('50.00', '4503599627370496.505')
  expect(validate(big).issues).toEqual([])
  expect(
    validate(
      big.replace(
        '9007199254740993.01</cbc:LineExtensionAmount>',
        '9007199254740993.02</cbc:LineExtensionAmount>',
      ),
    ).issues[0].expected,
  ).toBe('9007199254740993.01')
  const adjust = (charge: boolean, value: string) =>
    `<cac:AllowanceCharge><cbc:ChargeIndicator>${charge}</cbc:ChargeIndicator><cbc:Amount currencyID="EUR">${value}</cbc:Amount></cac:AllowanceCharge>`
  const adjusted = valid
    .replace('50.00', '49.95')
    .replace('<cac:Item>', adjust(true, '0.30') + adjust(false, '0.20') + '<cac:Item>')
  expect(validate(adjusted).issues).toEqual([])
  const r120 = (price: string) =>
    validate(valid.replace('50.00', price)).issues.some((i) => i.id.endsWith('R120'))
  expect(r120('50.01')).toBe(false)
  expect(r120('50.01001')).toBe(true)
})
test('multiple standard rates, document adjustments, prepayment and rounding reconcile independently', () => {
  function adjust(charge: boolean, value: string) {
    return `<cac:AllowanceCharge><cbc:ChargeIndicator>${charge}</cbc:ChargeIndicator><cbc:Amount currencyID="EUR">${value}</cbc:Amount>${category('S', '20.00')}</cac:AllowanceCharge>`
  }
  const doc = valid
    .replace('<cac:TaxTotal>', adjust(false, '5.01') + adjust(true, '4.99') + '<cac:TaxTotal>')
    .replace('100.00', '99.98')
    .replace('TaxExclusiveAmount currencyID="EUR">100.00', 'TaxExclusiveAmount currencyID="EUR">199.98')
    .replace('100.00</cbc:LineExtensionAmount>', '200.00</cbc:LineExtensionAmount>')
    .replace('20.00</cbc:TaxAmount>', '30.00</cbc:TaxAmount>')
    .replace(
      '</cac:TaxTotal>',
      `<cac:TaxSubtotal><cbc:TaxableAmount currencyID="EUR">100.00</cbc:TaxableAmount><cbc:TaxAmount currencyID="EUR">10.00</cbc:TaxAmount>${category('S', '10')}</cac:TaxSubtotal></cac:TaxTotal>`,
    )
    .replace('120.00', '229.98')
    .replace('120.00', '219.99')
    .replace(
      '<cbc:PayableAmount ',
      `<cbc:AllowanceTotalAmount currencyID="EUR">5.01</cbc:AllowanceTotalAmount><cbc:ChargeTotalAmount currencyID="EUR">4.99</cbc:ChargeTotalAmount><cbc:PrepaidAmount currencyID="EUR">10.00</cbc:PrepaidAmount><cbc:PayableRoundingAmount currencyID="EUR">0.01</cbc:PayableRoundingAmount><cbc:PayableAmount `,
    )
    .replace(exampleLine, exampleLine + exampleLine.replace('>1<', '>2<').replace('>20<', '>10<'))
  expect(validate(doc).issues).toEqual([])
  expect(validate(doc.replace('99.98', '100.00')).issues.map((i) => i.id)).toContain('BR-S-08')
})
test('one cent VAT tolerance, exact zero rates and accounting currency exception', () => {
  for (const [tax, ok] of [
    ['20.01', true],
    ['19.99', true],
    ['20.02', false],
  ] as const) {
    const issues = validate(valid.replaceAll('>20.00<', `>${tax}<`)).issues
    expect(issues.some((i) => i.id === 'BR-CO-17')).toBe(!ok)
  }
  for (const code of ['Z', 'E']) {
    const doc = valid
      .replaceAll('>S<', `>${code}<`)
      .replaceAll('>20<', '>0<')
      .replaceAll('>20.00<', '>0.00<')
      .replaceAll('>120.00<', '>100.00<')
    expect(validate(doc).issues).toEqual([])
  }
  const doc = valid
    .replace('<cbc:BuyerReference>', '<cbc:TaxCurrencyCode>USD</cbc:TaxCurrencyCode><cbc:BuyerReference>')
    .replace(
      '<cac:LegalMonetaryTotal>',
      '<cac:TaxTotal><cbc:TaxAmount currencyID="USD">23.00</cbc:TaxAmount></cac:TaxTotal><cac:LegalMonetaryTotal>',
    )
  expect(validate(doc).issues).toEqual([])
})
test('positive due requires a date or a terms note, but zero due does not', () => {
  const doc = valid.replace('<cbc:DueDate>2026-03-31</cbc:DueDate>', '')
  expect(validate(doc).issues.map((i) => i.id)).toEqual(['BR-CO-25'])
  expect(
    validate(
      doc.replace(
        '<cac:TaxTotal>',
        '<cac:PaymentTerms><cbc:Note>Net 30</cbc:Note></cac:PaymentTerms><cac:TaxTotal>',
      ),
    ).valid,
  ).toBe(true)
  expect(
    validate(
      doc.replace(
        '<cbc:PayableAmount currencyID="EUR">120.00',
        '<cbc:PrepaidAmount currencyID="EUR">120.00</cbc:PrepaidAmount><cbc:PayableAmount currencyID="EUR">0.00',
      ),
    ).valid,
  ).toBe(true)
})
