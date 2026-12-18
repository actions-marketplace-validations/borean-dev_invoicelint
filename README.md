# InvoiceLint

**Validate UBL 2.1 invoices and credit notes against 70 deterministic EN 16931 & Peppol BIS 3.0 rules before you transmit them.**

- Instant browser validator & rule reference: **https://invoicelint.borean.dev**
- Includes: **CLI**, **MCP stdio server** (`invoicelint mcp`), **GitHub Action**, and zero-server TypeScript engine.

## Quick Start

### Run with Bun (no global install)
```bash
bunx github:borean-dev/invoicelint validate invoice.xml
bunx github:borean-dev/invoicelint rules
```

### Standalone Linux x64 Binary
Download `invoicelint-linux-x64` from [Releases](https://github.com/borean-dev/invoicelint/releases/latest):
```bash
chmod +x invoicelint-linux-x64
./invoicelint-linux-x64 validate invoice.xml
```

### GitHub Action
```yaml
- name: Validate UBL XML invoices
  uses: borean-dev/invoicelint@v1
  with:
    path: fixtures/invoices
```

### MCP Server (Claude / Cursor / Agents)
```json
{
  "mcpServers": {
    "invoicelint": {
      "command": "bunx",
      "args": ["github:borean-dev/invoicelint", "mcp"]
    }
  }
}
```
Exposes `validate_ubl_invoice`, `explain_rule`, and `list_rules` over stdio JSON-RPC.


### MCP Server via Official OCI Image (Docker / GHCR)
```json
{
  "mcpServers": {
    "invoicelint": {
      "command": "docker",
      "args": ["run", "-i", "--rm", "ghcr.io/borean-dev/invoicelint:1.0.0"]
    }
  }
}
```

## Hosted Validation API
Need high-volume API validation (5,000 to 250,000+ invoices/month) or a self-hosted license? Visit **https://invoicelint.borean.dev** or contact `support@borean.dev`.

### Glama MCP Directory

[![InvoiceLint MCP server](https://glama.ai/mcp/servers/borean-dev/invoicelint/badges/score.svg)](https://glama.ai/mcp/servers/borean-dev/invoicelint)

View [InvoiceLint on Glama](https://glama.ai/mcp/servers/borean-dev/invoicelint) to browse available tools, check its quality score, or test the server online with [MCP Inspector](https://glama.ai/mcp/inspector).

## License
MIT — Copyright (c) 2026 [Borea](https://borean.dev).
