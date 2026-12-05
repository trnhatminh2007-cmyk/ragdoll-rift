import { describe, expect, it } from 'vitest';
import {
  isPlaytestEnabled,
  PlaytestLog,
  type PlaytestStorageLike,
} from '../src/playtest/PlaytestLog';

class FakeStorage implements PlaytestStorageLike {
  private readonly data = new Map<string, string>();

  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }

  removeItem(key: string): void {
    this.data.delete(key);
  }

  raw(key: string): string | null {
    return this.getItem(key);
  }
}

function createHarness(): {
  log: PlaytestLog;
  storage: FakeStorage;
  advance(ms: number): void;
} {
  let clock = 0;
  const storage = new FakeStorage();
  const log = new PlaytestLog({
    storage,
    now: () => clock,
    build: 'test-build',
    label: 'T1',
    device: 'desktop',
    viewport: '1280x800',
  });
  return {
    log,
    storage,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

describe('Week 7 local playtest log', () => {
  it('reads the opt-in query flag and ignores everything else', () => {
    expect(isPlaytestEnabled('?playtest=1')).toBe(true);
    expect(isPlaytestEnabled('?play=1p&playtest=yes')).toBe(true);
    expect(isPlaytestEnabled('?playtest=0')).toBe(false);
    expect(isPlaytestEnabled('?play=1p')).toBe(false);
    expect(isPlaytestEnabled('')).toBe(false);
  });

  it('measures first input latency once, from ready to first gameplay input', () => {
    const { log, advance } = createHarness();
    log.noteReady();
    advance(1500);
    log.noteFirstInput();
    advance(4000);
    log.noteFirstInput();

    expect(log.getSummary().firstInputLatencyMs).toBe(1500);
    // Playtime keeps running after the first input (1500 + 4000).
    expect(log.getSummary().playtimeMs).toBe(5500);
    log.noteEnd('death');
    expect(log.toText()).toContain('first_input_latency=1.50s');
  });

  it('records wave durations, max wave and the wave 1-2 dropout flag', () => {
    const { log, advance } = createHarness();
    log.noteReady();
    advance(1000);
    log.setWave(1);
    advance(40000);
    log.setWave(2);
    advance(30000);
    log.setWave(3);
    log.noteEnd('death');

    const summary = log.getSummary();
    expect(summary.maxWave).toBe(3);
    expect(summary.waveDurationsMs).toHaveLength(2);
    expect(summary.waveDurationsMs[0]).toBe(40000);
    expect(summary.waveDurationsMs[1]).toBe(30000);
    expect(summary.droppedAtWave12).toBe(false);
  });

  it('flags a tester who never passed wave 2', () => {
    const { log, advance } = createHarness();
    log.noteReady();
    advance(1000);
    log.setWave(1);
    advance(20000);
    log.setWave(2);
    log.noteEnd('quit');

    const summary = log.getSummary();
    expect(summary.maxWave).toBe(2);
    expect(summary.droppedAtWave12).toBe(true);
    expect(summary.endReason).toBe('quit');
  });

  it('keeps the best wave across restarts and counts deaths', () => {
    const { log, advance } = createHarness();
    log.noteReady();
    log.setWave(1);
    advance(10000);
    log.setWave(2);
    log.noteDeath();
    advance(5000);
    log.noteEnd('death');

    log.noteRestart();
    log.setWave(1);
    advance(8000);
    log.setWave(4);
    log.noteEnd('death');

    const summary = log.getSummary();
    expect(summary.maxWave).toBe(4);
    expect(summary.deaths).toBe(1);
    expect(summary.restarts).toBe(1);
    expect(summary.runs).toBe(2);
    expect(summary.endReason).toBe('death');
  });

  it('persists one entry per session in localStorage-compatible storage', () => {
    const { log, storage, advance } = createHarness();
    log.noteReady();
    log.setWave(1);
    advance(12000);
    log.noteEnd('quit');

    const raw = storage.raw('ragdoll.playtest.sessions.v1');
    expect(raw).not.toBeNull();
    const stored = JSON.parse(raw as string) as unknown[];
    expect(stored).toHaveLength(1);
    expect((stored[0] as { label: string }).label).toBe('T1');
  });

  it('rewrites the same session entry instead of duplicating it', () => {
    const { log, storage, advance } = createHarness();
    log.noteReady();
    log.setWave(1);
    advance(9000);
    // gameover is detected one step before the death event is read.
    log.noteEnd('death');
    log.noteDeath();

    const stored = JSON.parse(
      storage.raw('ragdoll.playtest.sessions.v1') as string,
    ) as Array<{ deaths: number }>;
    expect(stored).toHaveLength(1);
    expect(stored[0].deaths).toBe(1);
  });

  it('averages FPS samples and survives invalid values', () => {
    const { log } = createHarness();
    log.noteFps(60);
    log.noteFps(59);
    log.noteFps(0);
    log.noteFps(Number.NaN);
    expect(log.getSummary().avgFps).toBe(59.5);
  });
});
