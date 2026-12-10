// Case 27 compatibility wrapper over the generic seat MCP supervisor.
// The runner keeps its historical session prefix; new runners use seat-mcp.ts.
import {startSeatMcp as startSeat} from './seat-mcp.ts'
import type {SeatMcp, SeatMcpSpec} from './seat-mcp.ts'

export {health, readSeatLog, seatPort, stopSeatMcp, MCP_BASE_PORT} from './seat-mcp.ts'
export type {SeatMcp, SeatMcpSpec, ReadLogRow} from './seat-mcp.ts'

export async function startSeatMcp(spec: SeatMcpSpec): Promise<SeatMcp> {
  return startSeat({...spec, session: spec.session ?? `case27-seat-${spec.slot}`})
}
