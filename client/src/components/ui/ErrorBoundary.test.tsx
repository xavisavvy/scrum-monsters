import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ErrorBoundary } from './ErrorBoundary';

function Broken(): never {
  throw new Error('no WebGL');
}

describe('ErrorBoundary', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows nothing when the fallback is null', () => {
    const { container } = render(
      <ErrorBoundary fallback={null}>
        <Broken />
      </ErrorBoundary>,
    );
    expect(container.innerHTML).toBe('');
  });

  it('shows the error card when no fallback is given', () => {
    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>,
    );
    expect(screen.getByText('A Glitch in the Matrix!')).toBeTruthy();
  });
});
