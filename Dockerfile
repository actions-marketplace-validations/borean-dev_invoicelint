FROM oven/bun:1.3.13-alpine
WORKDIR /app
COPY package.json ./
COPY bun.lock ./
RUN bun install --frozen-lockfile --production --ignore-scripts
COPY src ./src

LABEL org.opencontainers.image.source="https://github.com/borean-dev/invoicelint"
LABEL org.opencontainers.image.licenses="MIT"
LABEL io.modelcontextprotocol.server.name="io.github.borean-dev/invoicelint"

ENTRYPOINT ["bun", "run", "/app/src/cli.ts", "mcp"]
