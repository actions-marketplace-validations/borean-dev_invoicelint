import { Element, parse, XmlError } from './xml'
import { abs, decimal, money, round, scale } from './decimal'
import { countries, currencies, creditCodes, invoiceCodes } from './codes'
import { byId, buyer, customization, itemTax, seller, totals, type Rule } from './rules'
export { rules, byId } from './rules'

export interface Issue extends Pick<Rule, 'id' | 'standard' | 'severity' | 'title' | 'hint'> {
  line: number
  column: number
  xpath: string
  actual: string
  expected: string
  fix: string
}
export interface Result {
  valid: boolean
  issues: Issue[]
  truncated: boolean
}
const P = 'PEPPOL-EN16931-R'
const escape = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
function snippet(node: Element, value: string, attr?: string, replacement?: string) {
  const attrs: string[] = []
  for (const [name, a] of node.attrs) if (name !== attr) attrs.push(` ${name}="${escape(a.value)}"`)
  if (attr) attrs.push(` ${attr}="${escape(replacement!)}"`)
  return `<${node.qname}${attrs.join('')}>${escape(value)}</${node.qname}>`
}
function date(s: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || s.startsWith('0000')) return false
  const d = new Date(s + 'T00:00:00Z')
  return Number.isFinite(d.getTime()) && d.toISOString().startsWith(s)
}
function diagnostic(
  id: string,
  actual: string,
  expected: string,
  xpath: string,
  pos: { line: number; column: number },
  fix?: string,
): Issue {
  const { standard, severity, title, hint, fixedXmlExample } = byId.get(id)!
  return {
    id,
    standard,
    severity,
    title,
    hint,
    line: pos.line,
    column: pos.column,
    xpath,
    actual,
    expected,
    fix: fix ?? fixedXmlExample,
  }
}
export function validate(xml: string): Result {
  let root: Element
  try {
    root = parse(xml)
  } catch (e) {
    if (!(e instanceof XmlError)) throw e
    return {
      valid: false,
      truncated: false,
      issues: [diagnostic('XML', e.message, 'well-formed XML', e.xpath, e.pos)],
    }
  }
  const issues: Issue[] = []
  const limit = Symbol('diagnostic limit')
  try {
    check(root, (issue) => {
      if (issues.length === 200) throw limit
      issues.push(issue)
    })
  } catch (e) {
    if (e !== limit) throw e
    return { valid: false, issues, truncated: true }
  }
  return { valid: !issues.some((i) => i.severity === 'fatal'), issues, truncated: false }
}

function check(root: Element, emit: (issue: Issue) => void) {
  const credit = root.name === 'cn:CreditNote'
  const lineName = credit ? 'cac:CreditNoteLine' : 'cac:InvoiceLine'
  const qtyName = credit ? 'cbc:CreditedQuantity' : 'cbc:InvoicedQuantity'
  const doc = credit ? 'CreditNote' : 'Invoice'
  function report(
    id: string,
    parent: Element,
    path: string,
    expected: string,
    fix?: string,
    actual?: string,
  ) {
    let target = parent,
      suffix = '',
      attr = ''
    for (const part of path ? path.split('/') : []) {
      if (part.startsWith('@')) attr = part.slice(1)
      const next = !suffix && target.at(part)
      if (!next) suffix += '/' + part
      else target = next
    }
    const attribute = attr && target.attrs.get(attr)
    const value = actual ?? (attribute ? attribute.value : suffix ? '(missing)' : target.text)
    if (credit && !fix)
      fix = byId
        .get(id)!
        .fixedXmlExample.replaceAll('InvoiceLine', 'CreditNoteLine')
        .replaceAll('InvoicedQuantity', 'CreditedQuantity')
        .replaceAll('InvoiceTypeCode', 'CreditNoteTypeCode')
        .replace('>380<', '>381<')
    emit(diagnostic(id, value, expected, target.xpath + suffix, attribute || target.pos, fix))
  }
  if (!credit && root.name !== 'ubl:Invoice')
    return report('UBL-ROOT', root, '', 'UBL Invoice or CreditNote', undefined, root.qname)
  const currency = root.at('cbc:DocumentCurrencyCode')?.text ?? ''
  const accounting = root.at('cbc:TaxCurrencyCode')?.text
  const lines = root.all(lineName)
  const total = root.at(totals)
  const vatTotals = root.all('cac:TaxTotal')
  const groups = vatTotals.filter((t) => t.at('cac:TaxSubtotal'))
  const breakdowns = groups.flatMap((g) => g.all('cac:TaxSubtotal'))
  const amount = (n?: Element) => (n ? decimal(n.text, 2) : undefined)
  const number = (n?: Element) => (n ? decimal(n.text) : undefined)
  const safeCurrency = currencies.has(currency) ? currency : 'EUR'
  function required(
    id: string,
    parent: Element,
    path: string,
    expected = 'non-empty value',
    ok: (s: string) => boolean = Boolean,
  ) {
    const field = parent.at(path)
    if (!field || !ok(field.text)) report(id, parent, path, expected)
  }
  function reconcile(id: string, parent: Element, field: string, value: bigint, tolerance = 0n) {
    const node = parent.at(field)
    const actual = amount(node)
    if (actual !== undefined && abs(actual - value) <= tolerance) return
    const expected = money(value)
    report(
      id,
      parent,
      field,
      expected,
      node
        ? snippet(node, expected, 'currencyID', safeCurrency)
        : `<${field} currencyID="${safeCurrency}">${expected}</${field}>`,
    )
  }
  function inspect(node: Element) {
    const { name, parent } = node
    const monetary = name.startsWith('cbc:') && name.endsWith('Amount')
    const other = name === qtyName || name === 'cbc:Percent' || name === 'cbc:BaseQuantity'
    if (monetary || other) {
      const cents = monetary && name !== 'cbc:PriceAmount' && parent?.parent?.name !== 'cac:Price'
      if (node.children.length || (cents ? amount(node) : number(node)) === undefined)
        report(
          'UBL-DECIMAL',
          node,
          '',
          cents ? 'decimal with at most 2 places' : 'decimal',
          snippet(node, '0.00'),
        )
    }
    if (monetary || node.attrs.has('currencyID')) {
      const converted =
        accounting &&
        name === 'cbc:TaxAmount' &&
        parent?.name === 'cac:TaxTotal' &&
        !parent.at('cac:TaxSubtotal')
      const expected = converted ? accounting : currency
      if (expected && node.attr('currencyID') !== expected)
        report(P + '051', node, '@currencyID', expected, snippet(node, node.text, 'currencyID', expected))
    }
    const seen = new Set<string>()
    for (const child of node.children) {
      const tag = child.name
      if (
        (tag.startsWith('cbc:') &&
          tag !== 'cbc:Note' &&
          tag !== 'cbc:Description' &&
          tag !== 'cbc:PaymentID') ||
        tag === totals ||
        tag === 'cac:AccountingSupplierParty' ||
        tag === 'cac:AccountingCustomerParty' ||
        tag === 'cac:Price' ||
        tag === 'cac:Item' ||
        tag === 'cac:Party' ||
        tag === 'cac:ClassifiedTaxCategory' ||
        tag === 'cac:TaxCategory'
      ) {
        if (seen.has(tag))
          report(
            'UBL-CARDINALITY',
            child,
            '',
            'one occurrence',
            snippet(node.at(tag)!, node.at(tag)!.text),
            'duplicate',
          )
        seen.add(tag)
      }
      inspect(child)
    }
  }
  inspect(root)
  required('BR-01', root, 'cbc:CustomizationID')
  required('BR-02', root, 'cbc:ID')
  required('BR-03', root, 'cbc:IssueDate', 'YYYY-MM-DD', date)
  required(
    'BR-04',
    root,
    `cbc:${doc}TypeCode`,
    credit ? 'UNCL1001 credit note code (e.g. 381)' : 'UNCL1001 invoice code (e.g. 380)',
    (s) => (credit ? creditCodes : invoiceCodes).has(s),
  )
  required('BR-05', root, 'cbc:DocumentCurrencyCode', 'ISO 4217', (s) => currencies.has(s))
  required(P + '001', root, 'cbc:ProfileID', 'business process identifier')
  required(P + '004', root, 'cbc:CustomizationID', customization, (s) => s === customization)
  for (const [path, name, address, country, endpoint] of [
    [seller, '06', '08', '09', '020'],
    [buyer, '07', '10', '11', '010'],
  ]) {
    required('BR-' + name, root, path + '/cac:PartyLegalEntity/cbc:RegistrationName')
    if (!root.at(path + '/cac:PostalAddress'))
      report('BR-' + address, root, path + '/cac:PostalAddress', 'postal address')
    required(
      'BR-' + country,
      root,
      path + '/cac:PostalAddress/cac:Country/cbc:IdentificationCode',
      'ISO 3166-1 alpha-2',
      (s) => countries.has(s),
    )
    const endpointNode = root.at(path + '/cbc:EndpointID')
    if (!endpointNode?.text)
      report(P + endpoint, root, path + '/cbc:EndpointID', 'participant ID with schemeID')
    else if (!endpointNode.attr('schemeID').trim())
      report(
        P + endpoint,
        endpointNode,
        '@schemeID',
        'EAS scheme',
        snippet(endpointNode, endpointNode.text, 'schemeID', '0208'),
      )
  }
  for (const [i, tag] of [
    'LineExtensionAmount',
    'TaxExclusiveAmount',
    'TaxInclusiveAmount',
    'PayableAmount',
  ].entries())
    required(`BR-${12 + i}`, root, totals + '/cbc:' + tag, 'monetary amount')
  if (!lines.length) report('BR-16', root, lineName, 'at least one line')

  const registration =
    root
      .at(seller)
      ?.all('cac:PartyTaxScheme')
      .some((t) => t.at('cbc:CompanyID')?.text && t.at('cac:TaxScheme/cbc:ID')?.text) ||
    root
      .at('cac:TaxRepresentativeParty')
      ?.all('cac:PartyTaxScheme')
      .some((t) => t.at('cbc:CompanyID')?.text && t.at('cac:TaxScheme/cbc:ID')?.text === 'VAT')
  const bases = new Map<bigint, bigint>()
  const used = new Set<string>()
  const missingRegistration = new Set<number>()
  function classify(cat: Element | undefined, kind: 0 | 1 | 2, net: bigint) {
    const code = cat?.at('cbc:ID')?.text
    if (!cat || !code || !['S', 'E', 'Z'].includes(code)) return
    used.add(code)
    const rate = number(cat.at('cbc:Percent'))
    if (code === 'S') {
      if (!registration && !missingRegistration.has(kind)) {
        report(
          `BR-S-0${2 + kind}`,
          root,
          seller + '/cac:PartyTaxScheme/cbc:CompanyID',
          'seller tax or representative VAT identifier',
        )
        missingRegistration.add(kind)
      }
      if (rate !== undefined) bases.set(rate, (bases.get(rate) ?? 0n) + net)
    }
    if (rate === undefined || (code === 'S' ? rate <= 0n : rate !== 0n)) {
      report(`BR-${code}-0${5 + kind}`, cat, 'cbc:Percent', code === 'S' ? '> 0' : '0')
      if (code !== 'S') report(`BR-${code}-01`, cat, 'cbc:Percent', '0', '<cbc:Percent>0</cbc:Percent>')
    }
  }
  function adjustments(parent: Element) {
    let charges = 0n,
      allowances = 0n,
      hasCharges = false,
      hasAllowances = false
    for (const adj of parent.all('cac:AllowanceCharge')) {
      const flag = adj.at('cbc:ChargeIndicator')?.text
      if (flag !== 'true' && flag !== 'false' && flag !== '1' && flag !== '0') {
        report('UBL-ADJUSTMENT', adj, 'cbc:ChargeIndicator', 'true or false')
        continue
      }
      const charge = flag === 'true' || flag === '1'
      const val = amount(adj.at('cbc:Amount'))
      if (parent === root) {
        required(charge ? 'BR-36' : 'BR-31', adj, 'cbc:Amount', 'adjustment amount')
        required(charge ? 'BR-37' : 'BR-32', adj, 'cac:TaxCategory/cbc:ID', 'VAT category')
        classify(adj.at('cac:TaxCategory'), charge ? 2 : 1, (charge ? 1n : -1n) * (val ?? 0n))
      } else if (val === undefined)
        report(
          P + '120',
          adj,
          'cbc:Amount',
          'line adjustment amount',
          `<cbc:Amount currencyID="${safeCurrency}">0.00</cbc:Amount>`,
        )
      if (charge) {
        hasCharges = true
        charges += val ?? 0n
      } else {
        hasAllowances = true
        allowances += val ?? 0n
      }
    }
    return { charges, allowances, hasCharges, hasAllowances }
  }
  let lineSum = 0n
  for (const row of lines) {
    required('BR-21', row, 'cbc:ID')
    required('BR-22', row, qtyName, 'quantity')
    const qty = row.at(qtyName)
    if (!qty?.attr('unitCode').trim())
      report(
        'BR-23',
        row,
        qtyName + '/@unitCode',
        'quantity unit',
        qty && snippet(qty, qty.text, 'unitCode', 'C62'),
      )
    required('BR-24', row, 'cbc:LineExtensionAmount', 'line net amount')
    required('BR-25', row, 'cac:Item/cbc:Name')
    required('BR-26', row, 'cac:Price/cbc:PriceAmount', 'net price')
    const price = number(row.at('cac:Price/cbc:PriceAmount'))
    if (price !== undefined && price < 0n)
      report(
        'BR-27',
        row,
        'cac:Price/cbc:PriceAmount',
        '>= 0',
        snippet(row.at('cac:Price/cbc:PriceAmount')!, '0.00'),
      )
    const net = amount(row.at('cbc:LineExtensionAmount'))
    lineSum += net ?? 0n
    required('BR-CO-04', row, itemTax + '/cbc:ID', 'item VAT category')
    classify(row.at(itemTax), 0, net ?? 0n)
    const basis = row.at('cac:Price/cbc:BaseQuantity')
    const base = basis ? number(basis) : scale
    const quantity = number(qty)
    const { charges, allowances } = adjustments(row)
    if (!base || base < 0n) report(P + '121', row, 'cac:Price/cbc:BaseQuantity', '> 0')
    else if (quantity !== undefined && price !== undefined && net !== undefined) {
      const den = base * scale
      const num = quantity * price * 100n + (charges - allowances) * den
      if (abs(net * den - num) > 2n * den)
        reconcile(P + '120', row, 'cbc:LineExtensionAmount', round(num, den))
    }
  }
  const docAdj = adjustments(root)
  if (groups.length !== 1)
    report(P + '053', root, 'cac:TaxTotal', 'one total with breakdowns', undefined, String(groups.length))
  for (const code of used) {
    const count = breakdowns.filter((b) => b.at('cac:TaxCategory/cbc:ID')?.text === code).length
    if (count === 0 || (code !== 'S' && count !== 1))
      report(
        `BR-${code}-01`,
        root,
        'cac:TaxTotal/cac:TaxSubtotal',
        `${code === 'S' ? 'at least one' : 'one'} ${code} breakdown`,
        undefined,
        String(count),
      )
  }
  for (const group of groups) {
    let vat = 0n
    for (const b of group.all('cac:TaxSubtotal')) {
      required('BR-45', b, 'cbc:TaxableAmount', 'taxable amount')
      required('BR-46', b, 'cbc:TaxAmount', 'tax amount')
      required('BR-47', b, 'cac:TaxCategory/cbc:ID', 'category code')
      const code = b.at('cac:TaxCategory/cbc:ID')?.text
      const ratePath = 'cac:TaxCategory/cbc:Percent'
      if (code !== 'O') required('BR-48', b, ratePath, 'VAT rate')
      const rate = number(b.at(ratePath))
      const taxable = amount(b.at('cbc:TaxableAmount'))
      if (code === 'S') {
        if (rate === undefined || rate <= 0n)
          report('BR-S-01', b, ratePath, '> 0', '<cbc:Percent>20</cbc:Percent>')
        else {
          reconcile('BR-S-08', b, 'cbc:TaxableAmount', bases.get(rate) ?? 0n)
          bases.delete(rate)
        }
      } else if ((code === 'Z' || code === 'E') && rate !== 0n)
        report(`BR-${code}-01`, b, ratePath, '0', '<cbc:Percent>0</cbc:Percent>')
      if (taxable !== undefined && rate !== undefined)
        reconcile('BR-CO-17', b, 'cbc:TaxAmount', round(taxable * rate, 100n * scale), 1n)
      vat += amount(b.at('cbc:TaxAmount')) ?? 0n
    }
    reconcile('BR-CO-14', group, 'cbc:TaxAmount', vat)
  }
  for (const [rate, base] of bases)
    if (rate > 0n) {
      const pct = `${rate / scale}.${String(rate % scale).padStart(18, '0')}`.replace(/\.?0+$/, '')
      const fix = byId
        .get('BR-S-01')!
        .fixedXmlExample.replace('>20<', `>${pct}<`)
        .replace('100.00', money(base))
        .replace('20.00', money(round(base * rate, 100n * scale)))
        .replaceAll('EUR', safeCurrency)
      report(
        'BR-S-08',
        root,
        'cac:TaxTotal/cac:TaxSubtotal',
        `${money(base)} at ${pct}%`,
        fix,
        '(missing rate)',
      )
    }
  if (!total) return
  const value = (name: string) => amount(total.at('cbc:' + name))
  reconcile('BR-CO-10', total, 'cbc:LineExtensionAmount', lineSum)
  if (docAdj.hasAllowances || total.at('cbc:AllowanceTotalAmount'))
    reconcile('BR-CO-11', total, 'cbc:AllowanceTotalAmount', docAdj.allowances)
  if (docAdj.hasCharges || total.at('cbc:ChargeTotalAmount'))
    reconcile('BR-CO-12', total, 'cbc:ChargeTotalAmount', docAdj.charges)
  const ext = value('LineExtensionAmount'),
    excl = value('TaxExclusiveAmount'),
    incl = value('TaxInclusiveAmount')
  if (ext !== undefined)
    reconcile(
      'BR-CO-13',
      total,
      'cbc:TaxExclusiveAmount',
      ext - (value('AllowanceTotalAmount') ?? 0n) + (value('ChargeTotalAmount') ?? 0n),
    )
  const tax = amount(groups[0]?.at('cbc:TaxAmount'))
  if (excl !== undefined && tax !== undefined)
    reconcile('BR-CO-15', total, 'cbc:TaxInclusiveAmount', excl + tax)
  if (incl !== undefined)
    reconcile(
      'BR-CO-16',
      total,
      'cbc:PayableAmount',
      incl - (value('PrepaidAmount') ?? 0n) + (value('PayableRoundingAmount') ?? 0n),
    )
  if (
    (value('PayableAmount') ?? 0n) > 0n &&
    ![root.at('cbc:DueDate'), root.at('cac:PaymentMeans/cbc:PaymentDueDate')].some(
      (d) => d && date(d.text),
    ) &&
    !root.all('cac:PaymentTerms').some((t) => t.at('cbc:Note')?.text)
  )
    report('BR-CO-25', root, 'cbc:DueDate', 'valid due date or payment terms')
}
