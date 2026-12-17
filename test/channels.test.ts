import { test, expect } from 'bun:test'
import { math, valid } from '../src/samples'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
async function cli(args: string[], input = '') {
  const p = Bun.spawn([process.execPath, 'src/cli.ts', ...args], {
    stdin: Buffer.from(input),
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const [out, err, status] = await Promise.all([
    new Response(p.stdout).text(),
    new Response(p.stderr).text(),
    p.exited,
  ])
  return { out, err, status }
}
test('CLI uses CI exit codes and emits machine-readable diagnostics', async () => {
  const dir = await mkdtemp(tmpdir() + '/invoice-'),
    path = dir + '/bill.xml'
  try {
    await writeFile(path, valid)
    expect(await cli(['validate', path])).toMatchObject({ status: 0, out: expect.stringContaining('valid') })
    await writeFile(path, math)
    const json = await cli(['validate', path, '--format', 'json'])
    expect(json.status).toBe(1)
    expect(JSON.parse(json.out).issues[0].expected).toBe('100.00')
    const report = JSON.parse((await cli(['validate', path, '--format', 'sarif'])).out)
    expect(report.runs[0].results[0]).toMatchObject({ ruleId: 'BR-CO-10', level: 'error' })
    expect((await cli(['validate', path])).out).toContain('BR-CO-10')
    expect((await cli(['validate', dir + '/missing.xml'])).status).toBe(2)
    expect((await cli(['rules'])).out).toContain('PEPPOL-EN16931-R120')
  } finally {
    await rm(dir, { recursive: true })
  }
})
test('newline JSON-RPC handshake, notification silence, discovery, both tools and errors', async () => {
  const messages = [
    { id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
    { method: 'notifications/initialized' },
    { id: 1, method: 'tools/list' },
    { id: 2, method: 'tools/call', params: { name: 'validate_ubl_invoice', arguments: { xml: math } } },
    {
      id: 'explain',
      method: 'tools/call',
      params: { name: 'explain_invoice_rule', arguments: { ruleId: 'BR-CO-10' } },
    },
    { id: 4, method: 'missing' },
    { id: 5, method: 'tools/call', params: { name: 'validate_ubl_invoice', arguments: {} } },
  ].map((m) => JSON.stringify({ jsonrpc: '2.0', ...m }))
  const response = await cli(['mcp'], messages.join('\n') + '\n{\n')
  expect(response.status).toBe(0)
  const frames = response.out
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
  expect(frames.map((f) => f.id)).toEqual([0, 1, 2, 'explain', 4, 5, null])
  expect(frames[0].result.protocolVersion).toBe('2025-06-18')
  expect(frames[1].result.tools.map((t: any) => t.name)).toEqual([
    'validate_ubl_invoice',
    'explain_invoice_rule',
  ])
  expect(JSON.parse(frames[2].result.content[0].text).issues[0].id).toBe('BR-CO-10')
  expect(frames[3].result.structuredContent.fixedXmlExample).toContain('100.00')
  expect(frames.slice(4).map((f) => f.error.code)).toEqual([-32601, -32602, -32700])
})
