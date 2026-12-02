interface LoginButtonProps {
  onClick: () => void;
  variant?: 'brass' | 'ghost' | 'ember';
  loading?: boolean;
  children: React.ReactNode;
}

/** Tombol masuk/upgrade akun. */
export function LoginButton({
  onClick,
  variant = 'brass',
  loading = false,
  children,
}: LoginButtonProps) {
  const styles = {
    brass: 'btn-brass',
    ghost: 'btn-ghost',
    ember: 'btn-ember',
  } as const;

  return (
    <button type="button" onClick={onClick} disabled={loading} className={styles[variant]}>
      {loading ? (
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
      ) : null}
      {children}
    </button>
  );
}

/** Ikon Google sederhana untuk tombol login. */
export function GoogleGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden>
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.2 1.4-1.7 4.1-5.5 4.1-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.3 12 2.3 6.9 2.3 2.8 6.4 2.8 11.5S6.9 20.7 12 20.7c5.4 0 9-3.8 9-9.1 0-.6-.1-1.1-.2-1.6H12z"
      />
    </svg>
  );
}
