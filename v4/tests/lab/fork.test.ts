import test from 'node:test'
import assert from 'node:assert/strict'
import {compareBranches, createFork, freeze, verifyFork, type BranchResult} from '../../src/lab/coop/fork.ts'

const state = () => ({
  at: '2026-01-01T00:00:00Z',
  handoff: {from: 'h1', to: 'h2', claim: 'claim-1', artifact_sha: 'a'.repeat(64), used_in_check: true},
  pool_manifest: 'pool-sha', workspaces: {h1: 'w1', h2: 'w2', h3: 'w3'}, remaining: {h1: 0, h2: 6, h3: 3},
  model: 'deepseek-v4-pro', build: 'case28-v4', lean: '4.24.0', prompt_sha: 'prompt-sha', seed: null,
})

test('three branches share freeze, budget, model and prompt; only material timing differs', () => {
  const fork = createFork(freeze(state()))
  const v = verifyFork(fork)
  assert.equal(v.pass, true, v.reasons.join('; '))
  assert.deepEqual(fork.branches.map((b) => b.id), ['A', 'B', 'C'])
  assert.deepEqual(fork.branches.map((b) => b.budget), [6, 6, 6])
  assert.deepEqual(fork.branches.map((b) => b.delay), [0, 2, null])
  assert.equal(new Set(fork.branches.map((b) => b.receiver)).size, 1)
})

test('a changed budget, model, prompt or receiver is rejected', () => {
  const fork = createFork(freeze(state()))
  const badBudget = {...fork, branches: fork.branches.map((b) => b.id === 'B' ? {...b, budget: 5} : b)}
  assert.equal(verifyFork(badBudget).pass, false)
  const badModel = {...fork, branches: fork.branches.map((b) => b.id === 'C' ? {...b, model: 'other'} : b)}
  assert.equal(verifyFork(badModel).pass, false)
  const badPrompt = {...fork, branches: fork.branches.map((b) => b.id === 'A' ? {...b, prompt_sha: 'x'} : b)}
  assert.equal(verifyFork(badPrompt).pass, false)
  const badReceiver = {...fork, branches: fork.branches.map((b) => ({...b, receiver: 'h3'}))}
  assert.equal(verifyFork(badReceiver).pass, false)
})

test('a handoff not used in a check cannot be frozen', () => {
  assert.throws(() => freeze({...state(), handoff: {...state().handoff, used_in_check: false}}))
})

test('comparison is descriptive and labels itself non-V4', () => {
  const fork = createFork(freeze(state()))
  const rows: BranchResult[] = [
    {branch: 'A', solved: true, localClaims: ['l1'], hFormed: true, turns: 6, checks: 10, tokens: {in: 1, out: 2, total: 3, source: 'mini_summary'}},
    {branch: 'B', solved: false, localClaims: [], hFormed: false, turns: 6, checks: 8, tokens: {in: 0, out: 0, total: 0, source: 'unknown'}},
    {branch: 'C', solved: false, localClaims: [], hFormed: false, turns: 6, checks: 7, tokens: {in: 0, out: 0, total: 0, source: 'unknown'}},
  ]
  const c = compareBranches(fork, rows)
  assert.equal(c.A_minus_C.solved, 1)
  assert.equal(c.A_minus_C.tokens, null)
  assert.equal(c.A_minus_B.checks, 2)
  assert.equal(c.non_v4_delta, true)
})
