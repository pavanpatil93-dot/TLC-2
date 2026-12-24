import React from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  resetKey?: string;
  title?: string;
  description?: string;
  onGoHome?: () => void;
  fallback?: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message = error instanceof Error && error.message ? error.message : 'Unexpected view error';
    return { hasError: true, errorMessage: message };
  }

  componentDidCatch(error: unknown): void {
    // Log diagnostic message safely without exposing tokens or user payloads.
    const msg = error instanceof Error ? error.name + ': ' + error.message : 'Unknown render error';
    console.error('[TLC ErrorBoundary]', msg);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  private handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }
    if (this.props.fallback !== undefined) {
      return this.props.fallback;
    }

    const title = this.props.title || 'We ran into a display issue';
    const description =
      this.props.description ||
      'This workspace could not finish rendering. Your account and saved records are safe. Retry this view or return to the homepage.';

    return (
      <section
        role="alert"
        aria-live="assertive"
        className="mx-auto my-10 max-w-lg rounded-xl border border-[#E6E3DD] bg-white p-6 text-center shadow-sm dark:border-[#272E34] dark:bg-[#171C20]"
      >
        <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[#FFF1EB] text-[#B84514] dark:bg-[#2F1E17] dark:text-[#F48A5D]">
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
        </div>
        <h2 className="text-lg font-bold text-[#202629] dark:text-[#F5F5F2]">{title}</h2>
        <p className="mt-2 text-sm text-[#646D72] dark:text-[#9AA3A8]">{description}</p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={this.handleRetry}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg bg-[#E96932] px-4 text-xs font-semibold text-[#121619] hover:bg-[#D85A24]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry View</span>
          </button>
          {this.props.onGoHome && (
            <button
              type="button"
              onClick={() => {
                this.handleRetry();
                this.props.onGoHome?.();
              }}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-[#DCD8D0] bg-white px-4 text-xs font-semibold text-[#202629] hover:bg-[#F4F2EE] dark:border-[#2F373D] dark:bg-[#121619] dark:text-[#F5F5F2] dark:hover:bg-[#20272C]"
            >
              <Home className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Go to Home</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (typeof window !== 'undefined') window.location.reload();
            }}
            className="inline-flex min-h-11 items-center justify-center rounded-lg px-3 text-xs font-semibold text-[#646D72] underline hover:text-[#202629] dark:text-[#9AA3A8] dark:hover:text-[#F5F5F2]"
          >
            Reload Page
          </button>
        </div>
      </section>
    );
  }
}
