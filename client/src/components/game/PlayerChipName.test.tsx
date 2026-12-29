import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { PlayerChipName } from './PlayerChipName';

describe('PlayerChipName', () => {
  it('keeps the same-name suffix outside the truncated part', () => {
    const { container } = render(<PlayerChipName name="Hana (2)" />);
    const truncated = container.querySelector('.truncate');
    expect(truncated?.textContent).toBe('Hana');
    expect(container.textContent).toBe('Hana(2)');
    expect(container.firstElementChild?.getAttribute('title')).toBe('Hana (2)');
  });

  it('renders an ordinary name as one truncated span', () => {
    const { container } = render(<PlayerChipName name="Gus" />);
    expect(container.querySelectorAll('span')).toHaveLength(1);
    expect(container.querySelector('.truncate')?.textContent).toBe('Gus');
  });

  it('does not split a name that is only a parenthesised number', () => {
    const { container } = render(<PlayerChipName name="(2)" />);
    expect(container.querySelectorAll('span')).toHaveLength(1);
  });

  it('takes another maximum width for the name, with or without a suffix', () => {
    for (const name of ['Gus', 'Hana (2)']) {
      const { container } = render(<PlayerChipName name={name} className="max-w-[200px]" />);
      const truncated = container.querySelector('.truncate');
      expect(truncated?.className).toBe('truncate max-w-[200px]');
    }
  });
});
