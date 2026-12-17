import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { byId, validate } from './engine'
import { version } from '../package.json'

const tools = [
  {
    name: 'validate_ubl_invoice',
    description:
      'Check UBL XML against the InvoiceLint rule catalog. Technical validation only, not tax or legal advice.',
    inputSchema: {
      type: 'object',
      properties: { xml: { type: 'string' } },
      required: ['xml'],
      additionalProperties: false,
    },
  },
  {
    name: 'explain_invoice_rule',
    description: 'Look up one InvoiceLint rule with XML examples and a remediation hint.',
    inputSchema: {
      type: 'object',
      properties: { ruleId: { type: 'string' } },
      required: ['ruleId'],
      additionalProperties: false,
    },
  },
]
const protocols = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
function respond(line: string) {
  const error = (code: number, message: string, id: unknown = null) => ({
    jsonrpc: '2.0',
    id,
    error: { code, message },
  })
  let req
  try {
    req = JSON.parse(line)
  } catch {
    return error(-32700, 'Parse error')
  }
  if (
    req?.jsonrpc !== '2.0' ||
    typeof req.method !== 'string' ||
    ('id' in req && !['number', 'string'].includes(typeof req.id))
  )
    return error(-32600, 'Invalid Request')
  if (!('id' in req)) return
  const { id, method, params } = req
  const result = (result: unknown) => ({ jsonrpc: '2.0', id, result })
  if (method === 'initialize')
    return result({
      protocolVersion: protocols.includes(params?.protocolVersion) ? params.protocolVersion : protocols[0],
      serverInfo: { name: 'invoicelint', version },
      capabilities: { tools: {} },
    })
  if (method === 'ping') return result({})
  if (method === 'tools/list') return result({ tools })
  if (method !== 'tools/call') return error(-32601, 'Method not found', id)
  const tool = tools.find((t) => t.name === params?.name),
    args = params?.arguments
  if (
    !tool ||
    !args ||
    Object.keys(args).length !== 1 ||
    typeof args[tool.inputSchema.required[0]] !== 'string'
  )
    return error(-32602, 'Invalid tool or arguments', id)
  const value = tool.name === 'validate_ubl_invoice' ? validate(args.xml) : byId.get(args.ruleId)
  if (!value) return result({ isError: true, content: [{ type: 'text', text: 'Unknown invoice rule' }] })
  return result({ content: [{ type: 'text', text: JSON.stringify(value) }], structuredContent: value })
}
export async function serveMcp() {
  for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
    const frame = respond(line)
    if (frame && !process.stdout.write(JSON.stringify(frame) + '\n')) await once(process.stdout, 'drain')
  }
}
