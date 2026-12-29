import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  componentDidCatch(error: Error): void {
    console.error('Meridian boundary caught error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center canvas-bg ink-primary px-6">
          <div className="max-w-md w-full rounded-xl surface-bg border line-border p-7 text-center">
            <h1 className="text-lg font-semibold tracking-[-0.02em]">Something interrupted this view</h1>
            <p className="mt-2.5 text-[13px] ink-muted leading-relaxed break-words">
              {this.state.message.slice(0, 240)}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 px-4 py-2 rounded-md btn-primary text-[13px] font-medium"
            >
              Reload Meridian
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
