import { SaxesParser } from 'saxes'

const namespace = 'urn:oasis:names:specification:ubl:schema:xsd:'
export const basic = namespace + 'CommonBasicComponents-2'
export const aggregate = namespace + 'CommonAggregateComponents-2'
export const invoice = namespace + 'Invoice-2'
const credit = namespace + 'CreditNote-2'
const prefixes: Record<string, string> = {
  [basic]: 'cbc',
  [aggregate]: 'cac',
  [invoice]: 'ubl',
  [credit]: 'cn',
}
export const maxBytes = 2 * 1024 * 1024
export type Position = { line: number; column: number }
export class XmlError extends Error {
  constructor(
    message: string,
    readonly pos: Position,
    readonly xpath: string,
  ) {
    super(message)
  }
}
export class Element {
  text = ''
  children: Element[] = []
  private counts = new Map<string, number>()
  private index = 1
  constructor(
    readonly name: string,
    readonly qname: string,
    readonly pos: Position,
    readonly attrs: Map<string, Position & { value: string }>,
    readonly parent?: Element,
  ) {
    if (parent) {
      this.index = (parent.counts.get(name) ?? 0) + 1
      parent.counts.set(name, this.index)
      parent.children.push(this)
    }
  }
  get xpath(): string {
    const suffix = (this.parent?.counts.get(this.name) ?? 0) > 1 ? `[${this.index}]` : ''
    return `${this.parent?.xpath ?? ''}/${this.name}${suffix}`
  }
  at(path: string): Element | undefined {
    let node: Element | undefined = this
    for (const name of path.split('/')) node = node?.children.find((c) => c.name === name)
    return node
  }
  all(name: string) {
    return this.children.filter((c) => c.name === name)
  }
  attr(name: string) {
    return this.attrs.get(name)?.value ?? ''
  }
}

export function parse(xml: string): Element {
  const parser = new SaxesParser({ xmlns: true })
  let current: Element | undefined, root: Element | undefined
  let start: Position, attrs: Element['attrs']
  let depth = 0,
    count = 0,
    cursor = 0,
    line = 1,
    column = 1
  // SAX offsets are UTF-16 indices. Advance once, counting code points and XML newlines.
  function locate(offset: number) {
    while (cursor < offset) {
      const c = xml.codePointAt(cursor++)!
      if (c > 0xffff) cursor++
      if (c === 13 || c === 10) {
        if (c === 13 && xml[cursor] === '\n') cursor++
        line++
        column = 1
      } else column++
    }
    return { line, column }
  }
  function fail(message: string, pos: Position): never {
    throw new XmlError(message, pos, current?.xpath ?? '/')
  }
  if (xml.length > maxBytes || (xml.length > maxBytes / 3 && new TextEncoder().encode(xml).length > maxBytes))
    fail('XML exceeds 2 MiB', locate(0))
  parser.on('error', (err) =>
    fail(err.message.replace(/^\d+:\d+: /, ''), locate(Math.min(xml.length, parser.position - 1))),
  )
  parser.on('doctype', () => fail('DOCTYPE is not allowed', locate(xml.indexOf('<!DOCTYPE'))))
  parser.on('opentagstart', () => {
    start = locate(xml.lastIndexOf('<', parser.position - 1))
    if (++depth > 64 || ++count > 50000) fail('XML nesting or element limit exceeded', start)
    attrs = new Map()
  })
  parser.on('attribute', ({ name, value }) => {
    if (attrs.size >= 64) fail('Too many attributes', start)
    // The tokenizer has just consumed the closing quote. Literal quotes of the
    // same kind cannot occur in a well-formed attribute value.
    const end = parser.position - 1
    const quote = xml.lastIndexOf(xml[end], end - 1)
    attrs.set(name, { value, ...locate(xml.lastIndexOf(name, quote - 1)) })
  })
  parser.on('opentag', (tag) => {
    const prefix = Object.hasOwn(prefixes, tag.uri) && prefixes[tag.uri]
    const name = prefix ? `${prefix}:${tag.local}` : `unknown:${tag.local}`
    current = new Element(name, tag.name, start, attrs, current)
    root ??= current
  })
  const text = (s: string) => {
    if (current) current.text += s
  }
  parser.on('text', text)
  parser.on('cdata', text)
  parser.on('closetag', () => {
    current!.text = current!.text.trim()
    current = current!.parent
    depth--
  })
  parser.write(xml).close()
  return root!
}
