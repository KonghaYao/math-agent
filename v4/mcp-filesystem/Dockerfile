# math-mcp-files: read-only file MCP over Mirage DiskVFS.
#
# node:24-bookworm-slim is v24.22.3 here, which satisfies Mirage's
# engines range (^22.20 || ^24.12 || >=25). No node_modules are copied.
FROM node:24-bookworm-slim

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

COPY server.mjs ./

ENV FILES_ROOT=/workspace \
    PORT=18081 \
    HOST=0.0.0.0
EXPOSE 18081

RUN mkdir -p /workspace && chown node:node /workspace

USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||18081)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.mjs"]
