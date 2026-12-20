import { Component, type ErrorInfo, type ReactNode } from 'react';
import { logToApp } from '../bridge';
import { MESSAGES } from '../i18n/messages';
import { useLabStore } from '../../state/labStore';

interface State {
  failed: boolean;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    logToApp('error', `React error: ${error.message}\n${info.componentStack ?? ''}`);
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    const messages = MESSAGES[useLabStore.getState().language];
    return (
      <div className="fatal" role="alert">
        <h1>{messages['error.fatalTitle']}</h1>
        <p>{messages['error.fatalBody']}</p>
        <button type="button" className="button" onClick={() => window.location.reload()}>
          {messages['error.reload']}
        </button>
      </div>
    );
  }
}
