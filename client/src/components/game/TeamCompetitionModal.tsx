import React, { useEffect } from 'react';
import { TeamScoreboard } from './TeamScoreboard';

interface TeamCompetitionModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function TeamCompetitionModal({ isOpen, onClose }: TeamCompetitionModalProps) {
  // Listen on window: focus stays on the game area while the modal is open,
  // so an onKeyDown on the overlay never saw Escape. Tab is left alone — it
  // opens the controls (PlayerController).
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleOverlayClick = (e: React.MouseEvent) => {
    // Close modal only if clicking the overlay itself, not the content
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  return (
    <div 
      className="fixed inset-0 bg-black/70 flex items-center justify-center z-[60] p-4"
      onClick={handleOverlayClick}
    >
      <div className="animate-in fade-in-0 zoom-in-95 duration-200 max-w-4xl w-full max-h-[90vh] overflow-y-auto">
        <div className="relative">
          {/* Close button */}
          <button
            onClick={onClose}
            className="absolute -top-2 -right-2 z-10 bg-red-600 hover:bg-red-700 text-white rounded-full w-8 h-8 flex items-center justify-center font-bold text-sm border-2 border-red-500"
            title="Close (ESC)"
          >
            ×
          </button>
          
          {/* Team Competition Content */}
          <TeamScoreboard />
          
          {/* Keyboard hint */}
          <div className="mt-4 text-center">
            <p className="text-xs text-gray-400">
              Press <kbd className="px-1 py-0.5 bg-gray-700 rounded text-xs">ESC</kbd> or click outside to close
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}