#!/usr/bin/env bun
import { pathToFileURL } from 'node:url'
import { rules, validate } from './engine'
import { maxBytes } from './engine/xml'
import { serveMcp } from './mcp'
import { version } from '../package.json'

const usage = 'Usage: invoicelint validate <file.xml> [--format text|json|sarif] | rules | mcp'
async function main(args: string[]) {
  const [command, path, option, format = 'text'] = args
  if (command === 'mcp' && args.length === 1) {
    await serveMcp()
    return 0
  }
  if (command === 'rules' && args.length === 1) {
    for (const r of rules) console.log(`${r.id}\t${r.severity}\t${r.title}`)
    return 0
  }
  if (
    command !== 'validate' ||
    !path ||
    !(args.length === 2 || (args.length === 4 && option === '--format')) ||
    !['text', 'json', 'sarif'].includes(format)
  ) {
    console.error(usage)
    return 2
  }
  const file = Bun.file(path)
  if (file.size > maxBytes) throw new Error('XML exceeds 2 MiB')
  const report = validate(new TextDecoder('utf-8', { fatal: true }).decode(await file.bytes()))
  if (format === 'json') console.log(JSON.stringify(report))
  else if (format === 'sarif') {
    const uri = pathToFileURL(path).href
    const driver = {
      name: 'InvoiceLint',
      version,
      rules: rules.map((r) => ({ id: r.id, shortDescription: { text: r.title }, help: { text: r.hint } })),
    }
    const results = report.issues.map((i) => ({
      ruleId: i.id,
      level: i.severity === 'fatal' ? 'error' : 'warning',
      message: { text: `${i.title}: ${i.actual} → ${i.expected}. ${i.hint}` },
      locations: [
        {
          physicalLocation: {
            artifactLocation: { uri },
            region: { startLine: i.line, startColumn: i.column },
          },
        },
      ],
    }))
    console.log(
      JSON.stringify({
        $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
        version: '2.1.0',
        runs: [{ tool: { driver }, results }],
      }),
    )
  } else {
    for (const i of report.issues)
      console.log(
        `${path}:${i.line}:${i.column} ${i.id} ${i.title} (${i.xpath})\n  Actual: ${JSON.stringify(i.actual)}; expected: ${i.expected}\n  ${i.hint}\n  ${i.fix}`,
      )
    console.log(
      `${path}: ${report.valid ? 'valid' : 'invalid'} (${report.issues.length}${report.truncated ? '+' : ''} findings)`,
    )
  }
  return report.valid ? 0 : 1
}
try {
  process.exitCode = await main(process.argv.slice(2))
} catch (err) {
  console.error(err instanceof Error ? err.message : 'Input error')
  process.exitCode = 2
}
