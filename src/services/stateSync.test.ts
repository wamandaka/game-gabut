import { describe, expect, it } from 'vitest';
import {
  isDuplicateAction,
  isStateStale,
  pruneActionLog,
  recordAction,
  shouldAcceptState,
  staleVersionWarning,
  type PendingAction,
  type SyncableState,
} from './stateSync';

const NOW = '2026-01-01T00:00:00.000Z';

function state(version: number, updatedBy = 'u1'): SyncableState {
  return { version, updatedAt: NOW, updatedBy };
}

describe('shouldAcceptState — penolakan state versi lama', () => {
  it('menerima state pertama kali', () => {
    expect(shouldAcceptState(null, state(1))).toEqual({ accept: true, reason: 'first' });
  });

  it('menolak state dengan versi lebih rendah dan menandainya stale', () => {
    const decision = shouldAcceptState(state(5), state(4));
    expect(decision).toEqual({ accept: false, reason: 'stale-version' });
  });

  it('menolak state versi lama bahkan bila updatedAt lebih baru', () => {
    const local = { ...state(10), updatedAt: '2026-01-01T00:00:00.000Z' };
    const incoming = { ...state(9), updatedAt: '2026-01-01T00:00:59.000Z' };
    expect(shouldAcceptState(local, incoming).accept).toBe(false);
  });

  it('menerima state dengan versi lebih baru', () => {
    expect(shouldAcceptState(state(3), state(4))).toEqual({ accept: true, reason: 'newer' });
  });

  it('mendeteksi duplikasi echo dari penulis yang sama', () => {
    expect(shouldAcceptState(state(7, 'u1'), state(7, 'u1'))).toEqual({
      accept: false,
      reason: 'duplicate',
    });
  });

  it('menolak state tidak valid', () => {
    expect(shouldAcceptState(state(1), null)).toEqual({ accept: false, reason: 'invalid' });
    expect(shouldAcceptState(state(1), undefined)).toEqual({ accept: false, reason: 'invalid' });
    expect(shouldAcceptState(state(1), { ...state(2), version: Number.NaN })).toEqual({
      accept: false,
      reason: 'invalid',
    });
  });
});

describe('staleVersionWarning', () => {
  it('membuat warning yang menyebut kedua versi', () => {
    const warning = staleVersionWarning(state(5), state(3));
    expect(warning.level).toBe('warn');
    expect(warning.code).toBe('stale-version');
    expect(warning.message).toContain('3');
    expect(warning.message).toContain('5');
    expect(Date.parse(warning.at)).not.toBeNaN();
  });
});

describe('idempotensi aksi (anti-duplikasi saat reconnect)', () => {
  const action = (clientId: string, seq: number): PendingAction => ({
    clientId,
    seq,
    submittedAt: 1000,
  });

  it('mendeteksi aksi yang sama pernah dikirim', () => {
    const log = [action('c1', 1)];
    expect(isDuplicateAction(log, action('c1', 1))).toBe(true);
    expect(isDuplicateAction(log, action('c1', 2))).toBe(false);
    expect(isDuplicateAction(log, action('c2', 1))).toBe(false);
  });

  it('recordAction tidak menambahkan duplikat', () => {
    let log = recordAction([], action('c1', 1));
    expect(log).toHaveLength(1);
    log = recordAction(log, action('c1', 1));
    expect(log).toHaveLength(1);
    log = recordAction(log, action('c1', 2));
    expect(log).toHaveLength(2);
  });

  it('recordAction membatasi ukuran log', () => {
    let log: PendingAction[] = [];
    for (let seq = 1; seq <= 30; seq += 1) {
      log = recordAction(log, action('c1', seq), 10);
    }
    expect(log).toHaveLength(10);
    expect(log[0]!.seq).toBe(21);
  });

  it('pruneActionLog membuang entri yang terlalu tua', () => {
    const log: PendingAction[] = [
      { clientId: 'c1', seq: 1, submittedAt: 0 },
      { clientId: 'c1', seq: 2, submittedAt: 60_000 },
      { clientId: 'c1', seq: 3, submittedAt: 120_000 },
    ];
    const pruned = pruneActionLog(log, 120_000, 90_000);
    expect(pruned.map((e) => e.seq)).toEqual([2, 3]);
  });
});

describe('isStateStale', () => {
  it('menandai state yang lebih tua dari ambang batas', () => {
    const t = Date.parse(NOW);
    expect(isStateStale(NOW, t + 10_000, 30_000)).toBe(false);
    expect(isStateStale(NOW, t + 30_000, 30_000)).toBe(false);
    expect(isStateStale(NOW, t + 30_001, 30_000)).toBe(true);
  });

  it('menganggap timestamp tidak valid sebagai basi', () => {
    expect(isStateStale('bukan-tanggal', Date.now())).toBe(true);
    expect(isStateStale('', Date.now())).toBe(true);
  });
});
