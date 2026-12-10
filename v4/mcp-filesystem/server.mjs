// Read-only file MCP server over a Mirage DiskVFS mount.
//
// Every byte an MCP client reads is served by Mirage's session/VFS layer.
// Node's fs is only reachable through Mirage's DiskVFS/DiskAccessor, which
// confines paths to FILES_ROOT and refuses symlink components below the root.
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import {DiskVFS, MountMode, Workspace} from '@struktoai/mirage-node'
import * as z from 'zod/v4'

// Virtual mount point. Tool callers may spell paths as /workspace/... or as
// paths relative to it; both resolve to the same Mirage mount.
const MOUNT = '/workspace'
const ROOT = path.resolve(process.env.FILES_ROOT || MOUNT)
const PORT = Number(process.env.PORT || 18081)
const HOST = process.env.HOST || '0.0.0.0'
const SESSION_ID = process.env.MIRAGE_SESSION || 'mcp-files'
const MAX_BYTES = Number(process.env.MAX_BYTES || 1024 * 1024)
const MAX_BODY = 2 * 1024 * 1024
const TOOLS = ['read_text_file', 'list_directory']
const READ_LOG = process.env.READ_LOG ? path.resolve(process.env.READ_LOG) : ''

const disk = new DiskVFS({root: ROOT})
const workspace = new Workspace({[MOUNT]: [disk, MountMode.READ]})
const session = await workspace.session(SESSION_ID)

/**
 * Map a caller path onto the virtual mount.
 *
 * Accepted: "/workspace/case/TASK.md", "case/TASK.md", "." and "".
 * Refused: any other absolute path, NUL bytes and any ".." segment. Mirage
 * independently refuses lexical escapes and host symlinks below the root;
 * this check keeps those errors from depending on backend details.
 */
function virtualPath(input) {
  if (typeof input !== 'string') throw new Error('path must be a string')
  const raw = input.trim()
  if (raw.includes('\0')) throw new Error('path contains a NUL byte')
  let rel
  if (raw === '' || raw === '.' || raw === MOUNT) rel = ''
  else if (raw.startsWith(MOUNT + '/')) rel = raw.slice(MOUNT.length + 1)
  else if (raw.startsWith('/')) throw new Error('absolute path outside ' + MOUNT)
  else rel = raw
  const parts = rel.split('/')
  if (parts.includes('..')) throw new Error('parent traversal is not allowed')
  const clean = parts.filter((part) => part !== '' && part !== '.')
  return clean.length ? MOUNT + '/' + clean.join('/') : MOUNT
}

function logRead(tool, virtual, bytes) {
  if (!READ_LOG) return
  try {
    fs.mkdirSync(path.dirname(READ_LOG), {recursive: true})
    // Only path and byte count: never file content, never caller identity.
    fs.appendFileSync(READ_LOG, JSON.stringify({at: new Date().toISOString(), tool, path: virtual, bytes}) + '\n', {flag: 'a', mode: 0o600})
  } catch {
    // A log failure must not turn a read into a failure.
  }
}

function nameOf(virtual, entry) {
  const prefix = virtual === MOUNT ? MOUNT + '/' : virtual + '/'
  return entry.startsWith(prefix) ? entry.slice(prefix.length) : entry
}

function makeServer() {
  const server = new McpServer({name: 'case-files', version: '0.2.0'})

  server.registerTool('read_text_file', {
    description: 'Read a UTF-8 text file from the read-only case workspace. Paths may be absolute under /workspace (for example /workspace/case/TASK.md) or relative to it (case/TASK.md).',
    inputSchema: {path: z.string().describe('File path under /workspace, e.g. /workspace/case/TASK.md or case/TASK.md')},
    annotations: {readOnlyHint: true, destructiveHint: false, idempotentHint: true},
  }, async ({path: requested}) => {
    const virtual = virtualPath(requested)
    const stat = await session.vfs.stat(virtual)
    if (stat.type !== 'file') throw new Error('not a regular file: ' + virtual)
    if (typeof stat.size === 'number' && stat.size > MAX_BYTES) throw new Error('file exceeds ' + MAX_BYTES + ' bytes')
    const bytes = await session.vfs.read(virtual, {raw: true})
    if (bytes.byteLength > MAX_BYTES) throw new Error('file exceeds ' + MAX_BYTES + ' bytes')
    logRead('read_text_file', virtual, bytes.byteLength)
    let text
    try {
      text = new TextDecoder('utf-8', {fatal: true}).decode(bytes)
    } catch {
      throw new Error('not valid UTF-8: ' + virtual)
    }
    return {content: [{type: 'text', text}]}
  })

  server.registerTool('list_directory', {
    description: 'List files and directories in the read-only case workspace. Paths may be absolute under /workspace (for example /workspace/case) or relative to it (case).',
    inputSchema: {path: z.string().default('.').describe('Directory path under /workspace, e.g. /workspace/case or case')},
    annotations: {readOnlyHint: true, destructiveHint: false, idempotentHint: true},
  }, async ({path: requested}) => {
    const virtual = virtualPath(requested)
    const stat = await session.vfs.stat(virtual)
    if (stat.type !== 'directory') throw new Error('not a directory: ' + virtual)
    const entries = await session.vfs.readdir(virtual)
    logRead('list_directory', virtual, entries.length)
    const rows = []
    for (const entry of entries.sort()) {
      const info = await session.vfs.stat(entry)
      rows.push((info.type === 'directory' ? 'dir  ' : 'file ') + nameOf(virtual, entry) + (info.type === 'directory' ? '/' : ''))
    }
    return {content: [{type: 'text', text: rows.join('\n') || '(empty directory)'}]}
  })

  return server
}

async function readBody(req) {
  let body = ''
  req.setEncoding('utf8')
  for await (const chunk of req) {
    body += chunk
    if (body.length > MAX_BODY) throw new Error('request body too large')
  }
  return body
}

function json(res, code, value) {
  res.writeHead(code, {'content-type': 'application/json'})
  res.end(JSON.stringify(value))
}

const httpServer = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://localhost')

  if (url.pathname === '/healthz') {
    try {
      const stat = await session.vfs.stat(MOUNT)
      if (stat.type !== 'directory') throw new Error('mount is not a directory')
      json(res, 200, {ok: true, mount: MOUNT, root: ROOT, readOnly: true, tools: TOOLS})
    } catch {
      json(res, 503, {ok: false, mount: MOUNT, readOnly: true})
    }
    return
  }

  if (url.pathname !== '/mcp') {
    json(res, 404, {error: 'not found'})
    return
  }
  if (req.method !== 'POST') {
    // Stateless mode has no server-initiated stream to open.
    res.writeHead(405, {'content-type': 'application/json', allow: 'POST'}).end(JSON.stringify({jsonrpc: '2.0', error: {code: -32000, message: 'Method not allowed'}, id: null}))
    return
  }

  let parsed
  try {
    parsed = JSON.parse(await readBody(req))
  } catch (error) {
    const message = error instanceof Error && error.message === 'request body too large' ? 'Request body too large' : 'Parse error'
    json(res, message === 'Parse error' ? 400 : 413, {jsonrpc: '2.0', error: {code: -32700, message}, id: null})
    return
  }

  const server = makeServer()
  const transport = new StreamableHTTPServerTransport({sessionIdGenerator: undefined, enableJsonResponse: true})
  try {
    await server.connect(transport)
    await transport.handleRequest(req, res, parsed)
  } catch {
    if (!res.headersSent) json(res, 500, {jsonrpc: '2.0', error: {code: -32603, message: 'Internal error'}, id: null})
  } finally {
    res.on('close', () => {
      transport.close().catch(() => {})
      server.close().catch(() => {})
    })
  }
})

httpServer.listen(PORT, HOST, () => {
  const address = httpServer.address()
  const port = typeof address === 'object' && address ? address.port : PORT
  console.log(`case-files MCP listening on ${HOST}:${port}, mount=${MOUNT}, root=${ROOT}, read-only`)
})

let closing = false
async function shutdown() {
  if (closing) return
  closing = true
  await new Promise((resolve) => httpServer.close(resolve))
  await workspace.close().catch(() => {})
  process.exit(0)
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
