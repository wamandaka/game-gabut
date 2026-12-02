import { useEffect, useRef, useState } from 'react';
import type { UserProfile } from '@/types/user';

interface ProfileBadgeProps {
  profile: UserProfile | null;
  isAnonymous: boolean;
  saving: boolean;
  onUpdateName: (name: string) => Promise<void>;
  onUpgrade: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

/**
 * Lencana profil di header: menampilkan nama yang bisa diubah
 * dan status akun (anonim / Google).
 *
 * Perubahan nama dikirim ke Firestore lalu tercermin kembali
 * melalui subscription profil sehingga UI ikut berubah tanpa refresh.
 */
export function ProfileBadge({
  profile,
  isAnonymous,
  saving,
  onUpdateName,
  onUpgrade,
  onSignOut,
}: ProfileBadgeProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(profile?.displayName ?? '');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editing) setDraft(profile?.displayName ?? '');
  }, [profile?.displayName, editing]);

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  const submit = async () => {
    const next = draft.trim();
    if (!next || next === profile?.displayName) {
      setEditing(false);
      return;
    }
    await onUpdateName(next);
    setEditing(false);
  };

  const initials = (profile?.displayName ?? '?').slice(0, 2).toUpperCase();

  return (
    <div className="flex items-center gap-3">
      <div className="flex h-10 w-10 items-center justify-center rounded-full border border-brass-500/30 bg-brass-500/10 font-mono text-xs font-bold text-brass-300">
        {initials}
      </div>

      <div className="flex flex-col items-start">
        {editing ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
            className="flex items-center gap-2"
          >
            <input
              ref={inputRef}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              maxLength={24}
              className="field w-40 px-3 py-1.5 text-sm"
              aria-label="Nama tampilan"
            />
            <button type="submit" disabled={saving} className="btn-brass px-3 py-1.5 text-xs">
              {saving ? 'Menyimpan' : 'Simpan'}
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="btn-ghost px-3 py-1.5 text-xs"
            >
              Batal
            </button>
          </form>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="text-sm font-semibold text-cream-100 underline decoration-brass-500/40 underline-offset-4 transition-colors hover:decoration-brass-400"
              title="Ubah nama tampilan"
            >
              {profile?.displayName ?? 'Memuat…'}
            </button>
            <span className="text-[10px] uppercase tracking-[0.18em] text-cream-400/70">
              {isAnonymous ? 'Tamu · anonim' : 'Akun Google'}
            </span>
          </>
        )}
      </div>

      <div className="ml-2 flex items-center gap-2">
        {isAnonymous ? (
          <button type="button" onClick={() => void onUpgrade()} className="btn-ghost px-3 py-1.5 text-xs">
            Tautkan Google
          </button>
        ) : null}
        <button type="button" onClick={() => void onSignOut()} className="btn-ghost px-3 py-1.5 text-xs">
          Keluar
        </button>
      </div>
    </div>
  );
}
