// Append-only material index and fail-closed manifests for V4 seats.
// A path is accepted only if it is relative, normalized, not private, and the
// artifact's arm/visibility allows the requesting seat. Failed artifacts stay
// listed as `abandoned` so another seat can discover them.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import type {Group, Seat} from './seats.ts'

export type ArtifactKind = 'definition' | 'lemma' | 'counterexample' | 'bridge' | 'H' | 'demand' | 'failure' | 'note'
export type ArtifactStatus = 'published' | 'retracted' | 'abandoned'
export type Visibility = 'public' | 'H' | 'verifier' | 'review' | 'fork'

export interface Artifact {
  id: string
  author: string
  arm: string
  kind: ArtifactKind
  path: string
  sha256: string
  visibility: Visibility
  status: ArtifactStatus
  created_at: string
  summary: string
  tags: string[]
}

export interface MaterialEvent {
  seq: number
  at: string
  action: 'publish' | 'retract' | 'abandon'
  artifact: string
  by: string
  prior: string
  hash: string
}

export interface MaterialIndex {
  version: 1
  artifacts: Artifact[]
  events: MaterialEvent[]
}

export interface ManifestEntry {
  path: string
  sha256: string
  visibility: Visibility
  arm: string
}

export interface Manifest {
  seat: string
  group: Group
  root: string
  entries: ManifestEntry[]
  sha256: string
}

export const sha256 = (value: string | Buffer): string => createHash('sha256').update(value).digest('hex')

export function eventHash(prior: string, body: Record<string, unknown>): string {
  return sha256(prior + '\n' + JSON.stringify(body))
}

// Private, archival, report and answer-bearing locations. The list is
// intentionally path-based; the runner never reads these trees.
const PRIVATE = [
  /(^|\/)\.archive(\/|$)/i,
  /(^|\/)private(\/|$)/i,
  /(^|\/)packets(\/|$)/i,
  /(^|\/)reports?(\/|$)/i,
  /(^|\/)native-runs(\/|$)/i,
  /(^|\/)board\.html$/i,
  /(^|\/)REPORT\.md$/i,
  /(^|\/)FINDINGS\.md$/i,
  /(^|\/)audit\.json$/i,
  /(^|\/)outcomes\.json$/i,
  /(^|\/)lineage\.json$/i,
  /(^|\/)views(\/|$)/i,
]

export function safeRel(p: string): string {
  assert(typeof p === 'string' && p.length > 0, 'empty path')
  assert(!p.includes('\0') && !p.includes('\\'), 'unsafe path characters')
  assert(!path.isAbsolute(p) && !/^[A-Za-z]:/.test(p), 'absolute path is not allowed: ' + p)
  assert(!p.split('/').includes('..'), 'parent traversal is not allowed: ' + p)
  const norm = path.posix.normalize(p).replace(/\/+$/, '')
  assert(norm === p.replace(/\/+$/, '') && !norm.startsWith('../'), 'non-normalized path: ' + p)
  for (const rule of PRIVATE) assert(!rule.test(norm), 'private path is not allowed: ' + p)
  return norm
}

export function emptyIndex(): MaterialIndex {
  return {version: 1, artifacts: [], events: []}
}

function append(index: MaterialIndex, action: MaterialEvent['action'], artifact: string, by: string, at: string): void {
  const prior = index.events.at(-1)?.hash ?? ''
  const body = {seq: index.events.length + 1, at, action, artifact, by}
  index.events.push({...body, prior, hash: eventHash(prior, body)})
}

export interface PublishOptions {
  status?: ArtifactStatus
  baseDir?: string
}

export function publish(index: MaterialIndex, artifact: Artifact, opts: PublishOptions = {}): MaterialIndex {
  const p = safeRel(artifact.path)
  assert(artifact.id.trim() && artifact.author.trim() && artifact.arm.trim(), 'artifact identity')
  assert(artifact.summary.trim(), 'artifact summary must not be empty')
  assert(!index.artifacts.some((a) => a.id === artifact.id), 'duplicate artifact id ' + artifact.id)
  assert(/^[a-f0-9]{64}$/.test(artifact.sha256), 'artifact sha256 must be 64 hex characters')
  if (opts.baseDir) {
    const file = path.join(opts.baseDir, p)
    assert(fs.existsSync(file) && fs.statSync(file).isFile(), 'artifact file missing: ' + file)
    assert.equal(sha256(fs.readFileSync(file)), artifact.sha256, 'artifact digest mismatch: ' + p)
  }
  index.artifacts.push({...artifact, path: p, status: opts.status ?? artifact.status ?? 'published', tags: [...(artifact.tags ?? [])]})
  append(index, 'publish', artifact.id, artifact.author, artifact.created_at)
  return index
}

function transition(index: MaterialIndex, id: string, by: string, at: string, action: 'retract' | 'abandon'): MaterialIndex {
  const a = index.artifacts.find((x) => x.id === id)
  assert(a, 'unknown artifact ' + id)
  assert(a.status === 'published', 'artifact is not published: ' + id)
  a.status = action === 'retract' ? 'retracted' : 'abandoned'
  append(index, action, id, by, at)
  return index
}

export function retract(index: MaterialIndex, id: string, by: string, at = new Date().toISOString()): MaterialIndex {
  return transition(index, id, by, at, 'retract')
}

export function abandon(index: MaterialIndex, id: string, by: string, at = new Date().toISOString()): MaterialIndex {
  return transition(index, id, by, at, 'abandon')
}

export function verifyIndex(index: MaterialIndex): {pass: boolean, reason?: string} {
  try {
    let prior = ''
    for (let i = 0; i < index.events.length; i++) {
      const e = index.events[i]
      assert.equal(e.seq, i + 1, 'event sequence gap')
      assert.equal(e.prior, prior, 'event chain break')
      const body = {seq: e.seq, at: e.at, action: e.action, artifact: e.artifact, by: e.by}
      assert.equal(e.hash, eventHash(prior, body), 'event hash mismatch')
      prior = e.hash
    }
    for (const a of index.artifacts) safeRel(a.path)
    return {pass: true}
  } catch (error) {
    return {pass: false, reason: String(error)}
  }
}

// A seat may see: public artifacts; its own arm's H/review artifacts; H
// artifacts if it is the verifier; fork material only inside a fork branch.
export function visible(artifact: Artifact, seat: Seat, arm = seat.group): boolean {
  if (artifact.status !== 'published' && artifact.status !== 'abandoned') return false
  if (artifact.visibility === 'public') return true
  if (artifact.visibility === 'verifier') return seat.group === 'V'
  if (artifact.visibility === 'fork') return seat.group === 'FORK'
  if (artifact.visibility === 'H') return (seat.group === 'H' || seat.group === 'V') && artifact.arm === 'H'
  // review: only the same arm; verifier never sees review material.
  return seat.group === 'R' && artifact.arm === arm
}

export function discover(index: MaterialIndex, seat: Seat, query = ''): Artifact[] {
  const q = query.trim().toLowerCase()
  return index.artifacts.filter((a) => visible(a, seat)).filter((a) => {
    if (!q) return true
    return [a.id, a.kind, a.summary, a.author, ...a.tags].some((x) => x.toLowerCase().includes(q))
  })
}

function armAllowed(seat: Seat, artifactArm: string): boolean {
  if (seat.group === 'H' || seat.group === 'V' || seat.group === 'FORK') return artifactArm === 'H' || artifactArm === 'fork'
  return artifactArm === seat.group
}

export function manifestFor(seat: Seat, root: string, caseFiles: ManifestEntry[], index: MaterialIndex): Manifest {
  const entries: ManifestEntry[] = []
  for (const e of caseFiles) {
    safeRel(e.path)
    assert(e.path === 'case/' + e.path.split('/').slice(1).join('/'), 'case entry must live under case/')
    entries.push({...e, visibility: 'public', arm: 'public'})
  }
  for (const a of index.artifacts) {
    if (!visible(a, seat)) continue
    if (a.visibility !== 'public') assert(armAllowed(seat, a.arm), 'cross-arm material is not allowed: ' + a.id)
    entries.push({path: safeRel(a.path), sha256: a.sha256, visibility: a.visibility, arm: a.arm})
  }
  entries.sort((a, b) => a.path.localeCompare(b.path))
  const payload = JSON.stringify({seat: seat.id, group: seat.group, root, entries})
  return {seat: seat.id, group: seat.group, root, entries, sha256: sha256(payload)}
}

export function manifestHash(manifest: Manifest): string {
  return manifest.sha256
}

export function writeManifest(file: string, manifest: Manifest): void {
  fs.writeFileSync(file, JSON.stringify(manifest, null, 2) + '\n', {mode: 0o444, flag: 'wx'})
}

export function verifyManifest(manifest: Manifest, seat: Seat, baseDir?: string): {pass: boolean, reason?: string} {
  try {
    const seen = new Set<string>()
    for (const e of manifest.entries) {
      safeRel(e.path)
      assert(!seen.has(e.path), 'duplicate manifest path ' + e.path)
      seen.add(e.path)
      if (e.visibility !== 'public') assert(armAllowed(seat, e.arm), 'cross-arm manifest entry ' + e.path)
      if (baseDir) {
        const file = path.join(baseDir, e.path)
        assert(fs.existsSync(file), 'manifest file missing ' + e.path)
        assert.equal(sha256(fs.readFileSync(file)), e.sha256, 'manifest digest mismatch ' + e.path)
      }
    }
    return {pass: true}
  } catch (error) {
    return {pass: false, reason: String(error)}
  }
}

export function failedArtifacts(index: MaterialIndex): Artifact[] {
  return index.artifacts.filter((a) => a.status === 'abandoned' || a.kind === 'counterexample' || a.kind === 'failure')
}
