// Minimal entry point. This file reports the ported layout; it does not run a study.
export const version = '0.1.0'
export const layout = ['lab', 'mini', 'verify', 'runtime', 'tools'] as const
export const entry = {
  name: 'math-v4',
  version,
  modules: layout,
  note: 'Core run and recheck sources ported from the V3/V4 archive.',
}
if (process.argv[1] && import.meta.filename === process.argv[1]) {
  console.log(JSON.stringify(entry, null, 2))
}
