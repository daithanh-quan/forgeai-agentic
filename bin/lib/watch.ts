import { createPipeReader, getPipePath } from '../ui/pipe.js';
import { initialState, reducer } from '../ui/reducer.js';
import type { AppState, ForgeEvent } from '../ui/types.js';

function formatWatchStatus(state: AppState): string {
  if (state.disconnected) return 'DISCONNECTED';
  if (state.connected) return 'LIVE';
  return 'READY';
}

function renderWatchFrame(state: AppState, pipePath: string): void {
  const lines: string[] = [
    `ForgeAI Monitor [${formatWatchStatus(state)}] — pipe: ${pipePath}`,
    `Task: ${state.task ?? '(waiting for events)'}`,
  ];
  const agents = Object.values(state.agents);
  if (agents.length > 0) {
    lines.push('Agents: ' + agents.map((a) => `${a.agentId}(${a.status})`).join(', '));
  }
  const checks = Object.entries(state.checks);
  if (checks.length > 0) {
    lines.push('Checks: ' + checks.map(([name, status]) => `${name}:${status}`).join(', '));
  }
  const recentLogs = state.logs.slice(-10);
  if (recentLogs.length > 0) {
    lines.push('Activity:');
    for (const entry of recentLogs) {
      lines.push(`  - ${entry.text}`);
    }
  }
  const clear = process.stdout.isTTY ? '\x1b[2J\x1b[H' : '';
  process.stdout.write(`${clear}${lines.join('\n')}\n`);
}

function parseWatchEvent(line: string): ForgeEvent {
  try {
    return JSON.parse(line) as ForgeEvent;
  } catch {
    return { type: '_unknown', ts: Date.now() / 1000, raw: line };
  }
}

export function runWatch(): void {
  const pipePath = getPipePath();
  let state = initialState();
  renderWatchFrame(state, pipePath);

  const cleanup = createPipeReader(
    pipePath,
    (line) => {
      state = reducer(state, parseWatchEvent(line));
      renderWatchFrame(state, pipePath);
    },
    () => {
      state = reducer(state, { type: '_disconnected', ts: Date.now() / 1000 });
      renderWatchFrame(state, pipePath);
    },
  );

  const shutdown = (): void => {
    cleanup();
    process.exit(0);
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
