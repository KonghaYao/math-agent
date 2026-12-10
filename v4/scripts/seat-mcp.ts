// Generic per-seat read-only MCP supervisor. Each seat gets its own FILES_ROOT
// (case/ + own/ + materials/ + MANIFEST.json) and its own loopback port
// (18100 + slot). The read log lives outside FILES_ROOT so a seat cannot read
// the record of its own reads. The server is v4/mcp-filesystem/server.mjs.
import fs from 'node:fs'
import path from 'node:path'
import {spawn, type ChildProcess} from 'node:child_process'

export const MCP_BASE_PORT = 18100

export interface SeatMcpSpec {
  slot: number
  root: string
  host?: string
  port?: number
  readLog?: string
  session?: string
  env?: NodeJS.ProcessEnv
}

export interface SeatMcp {
  slot: number
  root: string
  host: string
  port: number
  url: string
  readLog: string
  pid: number | null
  child?: ChildProcess
  health: {ok: boolean, mount?: string, root?: string, readOnly?: boolean, tools?: string[]}
}

export interface ReadLogRow {
  at: string
  tool: 'read_text_file' | 'list_directory'
  path: string
  bytes: number
}

const serverPath = path.join(import.meta.dirname, '../mcp-filesystem/server.mjs')

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function seatPort(slot: number): number {
  if (!Number.isInteger(slot) || slot < 0 || slot > 99) throw new Error('slot must be 0..99')
  return MCP_BASE_PORT + slot
}

export function defaultReadLog(root: string): string {
  // Sibling, never inside FILES_ROOT.
  return path.resolve(root) + '.read-log.jsonl'
}

export async function health(port: number, host = '127.0.0.1', timeoutMs = 2000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(`http://${host}:${port}/healthz`, {signal: controller.signal})
    if (!res.ok) throw new Error(`healthz HTTP ${res.status}`)
    return await res.json() as SeatMcp['health']
  } finally {
    clearTimeout(timer)
  }
}

export async function startSeatMcp(spec: SeatMcpSpec): Promise<SeatMcp> {
  const root = path.resolve(spec.root)
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new Error('MCP root is not a directory: ' + root)
  const host = spec.host ?? '127.0.0.1'
  const port = spec.port ?? seatPort(spec.slot)
  if (port < 1 || port > 65535) throw new Error('invalid MCP port: ' + port)
  const readLog = path.resolve(spec.readLog ?? defaultReadLog(root))
  fs.mkdirSync(path.dirname(readLog), {recursive: true})
  const child = spawn(process.execPath, [serverPath], {
    stdio: ['ignore', 'ignore', 'ignore'],
    env: {
      ...process.env,
      ...spec.env,
      FILES_ROOT: root,
      HOST: host,
      PORT: String(port),
      MIRAGE_SESSION: spec.session ?? `case28-seat-${spec.slot}`,
      READ_LOG: readLog,
    },
  })
  const record: SeatMcp = {
    slot: spec.slot,
    root,
    host,
    port,
    url: `http://${host}:${port}/mcp`,
    readLog,
    pid: child.pid ?? null,
    child,
    health: {ok: false},
  }
  const deadline = Date.now() + 30_000
  let lastError = ''
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`MCP seat ${spec.slot} exited with ${child.exitCode}`)
    try {
      record.health = await health(port, host)
      if (record.health.ok) return record
      lastError = 'healthz not ok'
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
    }
    await sleep(200)
  }
  await stopSeatMcp(record)
  throw new Error(`MCP seat ${spec.slot} not healthy: ${lastError}`)
}

export async function stopSeatMcp(server: SeatMcp): Promise<void> {
  const child = server.child
  if (!child || child.exitCode !== null) return
  await new Promise<void>((resolve) => {
    const done = () => resolve()
    child.once('exit', done)
    child.kill('SIGTERM')
    setTimeout(() => {
      if (child.exitCode === null) child.kill('SIGKILL')
      resolve()
    }, 3000)
  })
}

export function readSeatLog(file: string): ReadLogRow[] {
  if (!fs.existsSync(file)) return []
  return fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean).map((line) => {
    const row = JSON.parse(line)
    if (typeof row.path !== 'string' || typeof row.bytes !== 'number' || typeof row.tool !== 'string') {
      throw new Error('malformed read log row')
    }
    return {at: String(row.at ?? ''), tool: row.tool, path: row.path, bytes: row.bytes}
  })
}

async function main() {
  const [op, ...args] = process.argv.slice(2)
  const value = (name: string) => {
    const i = args.indexOf('--' + name)
    return i >= 0 ? args[i + 1] : undefined
  }
  if (op === 'start') {
    const slot = Number(value('slot'))
    const root = value('root')
    if (!root) throw new Error('usage: seat-mcp.ts start --slot N --root DIR [--read-log FILE] [--port N] [--session NAME]')
    const server = await startSeatMcp({slot, root, readLog: value('read-log'), session: value('session'), port: value('port') ? Number(value('port')) : undefined})
    server.child?.unref()
    console.log(JSON.stringify({slot: server.slot, root: server.root, port: server.port, url: server.url, pid: server.pid, readLog: server.readLog, health: server.health}))
    return
  }
  if (op === 'health') {
    const port = Number(value('port'))
    console.log(JSON.stringify(await health(port, value('host') ?? '127.0.0.1')))
    return
  }
  if (op === 'log') {
    const file = value('file')
    if (!file) throw new Error('usage: seat-mcp.ts log --file FILE')
    console.log(JSON.stringify({rows: readSeatLog(file)}))
    return
  }
  throw new Error('usage: seat-mcp.ts start|health|log')
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  main().catch((error) => {
    console.error(String(error instanceof Error ? error.message : error))
    process.exitCode = 2
  })
}
