import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
}

interface State {
  message: string | null;
}

/**
 * Menangkap error runtime (termasuk konfigurasi Firebase yang belum diisi)
 * dan menampilkannya sebagai pesan yang jelas, bukan layar putih.
 */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { message: null };

  static getDerivedStateFromError(error: unknown): State {
    return {
      message: error instanceof Error ? error.message : 'Terjadi kesalahan yang tidak diketahui.',
    };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  override render(): ReactNode {
    if (this.state.message === null) return this.props.children;

    return (
      <div className="mx-auto flex min-h-[70vh] max-w-2xl flex-col items-center justify-center px-6 text-center">
        <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-full border border-ember-500/40 bg-ember-500/10">
          <span className="font-display text-2xl text-ember-400">!</span>
        </div>
        <h1 className="title-display mb-3 text-3xl text-cream-100">
          {this.props.fallbackTitle ?? 'Ada yang tidak beres'}
        </h1>
        <p className="mb-8 max-w-md text-sm leading-relaxed text-cream-300/80">{this.state.message}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="btn-brass"
        >
          Muat ulang halaman
        </button>
      </div>
    );
  }
}
