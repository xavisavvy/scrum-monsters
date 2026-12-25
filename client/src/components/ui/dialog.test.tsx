import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './dialog';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from './alert-dialog';
import { EmoteModal } from '@/components/game/EmoteModal';
import { DeveloperMenu } from './DeveloperMenu';

/** Opened by state, as most of the app's dialogs are, so Radix has no trigger to return to. */
function Harness({ alert = false }: { alert?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open</button>
      {alert ? (
        <AlertDialog open={open} onOpenChange={setOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Sure?</AlertDialogTitle>
              <AlertDialogDescription>Think about it</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogCancel>No</AlertDialogCancel>
          </AlertDialogContent>
        </AlertDialog>
      ) : (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent size="lg">
            <DialogHeader>
              <DialogTitle>Panel</DialogTitle>
              <DialogDescription>About it</DialogDescription>
            </DialogHeader>
            <DialogBody>Content</DialogBody>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

function openIt() {
  const opener = screen.getByRole('button', { name: 'Open' });
  opener.focus();
  fireEvent.click(opener);
  return opener;
}

describe('shared dialog shell', () => {
  it('is named and described, with a labelled close button outside the scrolling body', () => {
    render(<Harness />);
    openIt();
    const dialog = screen.getByRole('dialog', { name: 'Panel' });
    expect(document.getElementById(dialog.getAttribute('aria-describedby')!)?.textContent).toBe('About it');
    const close = screen.getByRole('button', { name: 'Close' });
    expect(close.closest('.game-scroll')).toBeNull();
    expect(screen.getByText('Content').className).toContain('game-scroll');
  });

  it.each([false, true])('Escape closes it and focus returns to the opener (alert: %s)', async (alert) => {
    render(<Harness alert={alert} />);
    const opener = openIt();
    const panel = screen.getByRole(alert ? 'alertdialog' : 'dialog');
    expect(panel.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape', code: 'Escape' });
    await waitFor(() => expect(screen.queryByRole(alert ? 'alertdialog' : 'dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });
});

describe('panels moved onto the shell', () => {
  it('the emote panel is a named dialog, closes on Escape and still sends', () => {
    const onClose = vi.fn();
    const onSubmit = vi.fn();
    render(<EmoteModal isOpen onClose={onClose} onSubmit={onSubmit} />);
    expect(screen.getByRole('dialog', { name: /Say Something/ })).toBeTruthy();
    const input = screen.getByLabelText(/Your Message/);
    fireEvent.change(input, { target: { value: 'fire' } });
    fireEvent.click(screen.getByRole('button', { name: /Say it/i }));
    expect(onSubmit).toHaveBeenCalledWith('fire');
    onClose.mockClear();
    fireEvent.keyDown(document.body, { key: 'Escape', code: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('the developer menu is a named dialog and closes on Escape', () => {
    const onClose = vi.fn();
    render(
      <DeveloperMenu
        isOpen
        onClose={onClose}
        onOpenCharacterTools={vi.fn()}
        onOpenBossTools={vi.fn()}
      />,
    );
    expect(screen.getByRole('dialog', { name: /Developer Tools/ })).toBeTruthy();
    fireEvent.keyDown(document.body, { key: 'Escape', code: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
