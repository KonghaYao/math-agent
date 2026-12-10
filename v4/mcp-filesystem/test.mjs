#!/usr/bin/env node
// End-to-end test: start the MCP server over a Docker-shaped fixture and call
// both tools through the official MCP client.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import fs from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'

const here = import.meta.dirname
const repo = path.resolve(here, '../..')
const source = path.join(repo, '.archive/26/public')
const temp = await fs.mkdtemp(path.join(repo, 'v4/.exp/mcp-filesystem-test-'))
const pass = (label) => console.log('ok   ' + label)
let child
let client

async function freePort() {
  const server = http.createServer()
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const {port} = server.address()
  await new Promise((resolve) => server.close(resolve))
  return port
}

function waitForListening(proc) {
  return new Promise((resolve, reject) => {
    let out = ''
    const timer = setTimeout(() => reject(new Error('server did not start')), 15000)
    proc.stdout.setEncoding('utf8')
    proc.stdout.on('data', (chunk) => {
      out += chunk
      const match = out.match(/listening on (?:[^\s:]+):(\d+)/)
      if (match) {
        clearTimeout(timer)
        resolve(Number(match[1]))
      }
    })
    proc.stderr.setEncoding('utf8')
    proc.stderr.on('data', (chunk) => process.stderr.write(chunk))
    proc.on('exit', (code) => {
      clearTimeout(timer)
      reject(new Error('server exited early with ' + code))
    })
  })
}

function textOf(result) {
  return (result.content ?? []).filter((part) => part.type === 'text').map((part) => part.text).join('')
}

try {
  await fs.mkdir(path.join(temp, 'case'))
  await fs.cp(source, path.join(temp, 'case'), {recursive: true})
  await fs.symlink('/etc/passwd', path.join(temp, 'case', 'escape.txt'))
  const task = await fs.readFile(path.join(source, 'TASK.md'), 'utf8')
  const problem = await fs.readFile(path.join(source, 'Problem.lean'), 'utf8')

  const port = await freePort()
  child = spawn(process.execPath, ['server.mjs'], {
    cwd: here,
    env: {...process.env, FILES_ROOT: temp, PORT: String(port), HOST: '127.0.0.1', MAX_BYTES: String(1024 * 1024)},
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const actual = await waitForListening(child)

  const health = await fetch(`http://127.0.0.1:${actual}/healthz`)
  assert.equal(health.status, 200)
  const healthBody = await health.json()
  assert.equal(healthBody.ok, true)
  assert.equal(healthBody.mount, '/workspace')
  pass('GET /healthz reports the read-only mount')

  client = new Client({name: 'case-files-test', version: '0.1.0'})
  const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${actual}/mcp`))
  await client.connect(transport)
  pass('MCP initialize over Streamable HTTP')

  const {tools} = await client.listTools()
  const names = tools.map((tool) => tool.name).sort()
  assert.deepEqual(names, ['list_directory', 'read_text_file'])
  pass('tools/list is ' + names.join(', '))

  const heading = textOf(await client.callTool({name: 'read_text_file', arguments: {path: '/workspace/case/TASK.md'}}))
  assert.equal(heading.split('\n')[0], task.split('\n')[0])
  assert.ok(heading.length > 100)
  pass('read_text_file /workspace/case/TASK.md returns the first line')

  const lean = textOf(await client.callTool({name: 'read_text_file', arguments: {path: 'case/Problem.lean'}}))
  assert.equal(lean, problem)
  assert.match(lean, /namespace Case26/)
  pass('read_text_file case/Problem.lean returns the exact source')

  const listing = textOf(await client.callTool({name: 'list_directory', arguments: {path: '/workspace/case'}}))
  assert.match(listing, /file TASK\.md/)
  assert.match(listing, /file Problem\.lean/)
  assert.doesNotMatch(listing, /escape\.txt/)
  pass('list_directory lists the fixture and hides host symlinks')

  for (const bad of ['../TASK.md', '/workspace/../Problem.lean', '/etc/passwd', 'case/../../etc/passwd']) {
    const result = await client.callTool({name: 'read_text_file', arguments: {path: bad}})
    assert.equal(result.isError, true, 'expected refusal for ' + bad)
    assert.doesNotMatch(textOf(result), /root:x:/)
    pass('refuses traversal/absolute escape: ' + bad)
  }

  const symlink = await client.callTool({name: 'read_text_file', arguments: {path: 'case/escape.txt'}})
  assert.equal(symlink.isError, true, 'expected symlink refusal')
  assert.doesNotMatch(textOf(symlink), /root:x:/)
  pass('refuses a host symlink below the mount root')

  const notDir = await client.callTool({name: 'list_directory', arguments: {path: '/workspace/case/TASK.md'}})
  assert.equal(notDir.isError, true)
  pass('list_directory refuses a file path')
} finally {
  if (client) await client.close().catch(() => {})
  if (child) {
    child.kill('SIGTERM')
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 5000)
      child.on('exit', () => {
        clearTimeout(timer)
        resolve()
      })
    })
  }
  await fs.rm(temp, {recursive: true, force: true})
}

console.log('PASS mcp-filesystem')
