import React, { useRef, useState } from 'react';
import { toast } from 'sonner';
import { RetroButton } from '@/components/ui/retro-button';
import { RetroCard } from '@/components/ui/retro-card';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useGameState } from '@/lib/stores/useGameState';
import { useClassMastery } from '@/lib/stores/useClassMastery';
import { AVATAR_CLASSES, AvatarClass } from '@/lib/gameTypes';
import { CharacterDetailsPanel } from './CharacterDetailsPanel';
import { getAvatarImage } from '@/lib/avatarImages';
import { MasteryBadge } from './MasteryBadge';
import { MasteryProgressBar } from './MasteryProgressBar';
import { AvatarGrid } from './phone/AvatarGrid';
import { useIsMobile } from '@/hooks/use-is-mobile';
import { PHONE_PILL_PADDING, usePillBar } from '@/lib/hooks/usePillBar';
import { usePhoneToastArea } from '@/lib/hooks/usePhoneToastArea';
import './phone/phone-avatar.css';

/** `onDone` is for changing character from the lobby: it starts at your own, can be cancelled, and is told when you are finished. */
export function AvatarSelection({ onDone }: { onDone?: () => void } = {}) {
  const [selectedAvatar, setSelectedAvatar] = useState<AvatarClass>(
    () => (onDone && useGameState.getState().currentPlayer?.avatar) || 'warrior',
  );
  const { emit } = useWebSocket();
  const { currentPlayer } = useGameState();
  const { getMasteryForClass } = useClassMastery();
  const isMobile = useIsMobile();

  const handleConfirmAvatar = () => {
    // Offline the change would be lost without a word, so stay here.
    if (onDone && !useWebSocket.getState().isConnected) {
      toast.error("You're offline. Try again once you're reconnected.");
      return;
    }
    emit('select_avatar', { avatarClass: selectedAvatar });
    onDone?.();
  };

  const renderAvatarSprite = (avatarClass: AvatarClass) => {
    const { color } = AVATAR_CLASSES[avatarClass];
    const avatarImage = getAvatarImage(avatarClass);
    
    if (avatarImage) {
      return (
        <div className="w-16 h-16 mx-auto mb-2 rounded border-2 border-gray-600 overflow-hidden retro-pixel-border">
          <img
            src={avatarImage}
            alt={avatarClass}
            className="w-full h-full object-cover"
            style={{ imageRendering: 'pixelated' }}
          />
        </div>
      );
    }
    
    // Fallback for classes without images (like rogue)
    return (
      <div
        className="w-16 h-16 mx-auto mb-2 rounded border-2 border-gray-600 flex items-center justify-center retro-pixel-border"
        style={{ backgroundColor: color }}
      >
        <span className="text-2xl font-bold text-white">
          {avatarClass.charAt(0).toUpperCase()}
        </span>
      </div>
    );
  };

  if (isMobile) {
    return (
      <PhoneAvatarSelection
        playerName={currentPlayer?.name}
        selected={selectedAvatar}
        onSelect={setSelectedAvatar}
        onConfirm={handleConfirmAvatar}
        onCancel={onDone}
      />
    );
  }

  return (
    <div className="flex items-center justify-center min-h-screen p-4 pb-safe" style={{ minHeight: '100dvh' }}>
      <div className="flex flex-col lg:flex-row gap-6 w-full max-w-7xl">
        {/* Left side - Character Selection */}
        <div className="flex-1">
          <RetroCard title="Choose Your Avatar" className="h-full">
            <div className="space-y-6">
              <div className="text-center">
                <p className="text-lg">
                  Welcome, <span className="retro-text-glow-light">{currentPlayer?.name}</span>!
                </p>
                <p className="text-sm text-gray-400 mt-2">
                  Choose your avatar class for the upcoming battle
                </p>
              </div>
              
              <div className="avatar-selection-grid" data-hint-target="avatar-grid">
                {Object.entries(AVATAR_CLASSES).map(([key, info]) => {
                  const avatarClass = key as AvatarClass;
                  const isSelected = selectedAvatar === avatarClass;
                  const masteryData = getMasteryForClass(avatarClass);
                  const showBadge = masteryData && masteryData.currentTier !== 'Novice';

                  return (
                    <div
                      key={avatarClass}
                      className={`avatar-card ${isSelected ? 'selected' : ''}`}
                      onClick={() => setSelectedAvatar(avatarClass)}
                    >
                      {renderAvatarSprite(avatarClass)}
                      <h4 className="font-bold text-sm">{info.name}</h4>
                      <p className="text-xs text-gray-400 mt-1">{info.description}</p>

                      {/* Progressive disclosure: Show mastery badge only for Expert/Master */}
                      {showBadge && (
                        <div className="mt-2">
                          <MasteryBadge tier={masteryData.currentTier} size="sm" />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              
              <div className="text-center" data-hint-target="avatar-confirm">
                <RetroButton
                  onClick={handleConfirmAvatar}
                  className="px-8"
                >
                  Confirm Avatar
                </RetroButton>
                {onDone && (
                  <RetroButton variant="secondary" onClick={onDone} className="ml-3 px-8">
                    Cancel
                  </RetroButton>
                )}
              </div>
            </div>
          </RetroCard>
        </div>

        {/* Right side - Character Details (Desktop) */}
        <div className="flex-shrink-0 lg:block hidden">
          <CharacterDetailsPanel selectedClass={selectedAvatar} />
          {/* Mastery progress bar for selected class */}
          <MasteryProgressBar avatarClass={selectedAvatar} className="mt-4" />
        </div>

        {/* Character Details (Mobile - Stacked Below) */}
        <div className="lg:hidden w-full">
          <CharacterDetailsPanel selectedClass={selectedAvatar} />
          {/* Mastery progress bar for selected class */}
          <MasteryProgressBar avatarClass={selectedAvatar} className="mt-4" />
        </div>
      </div>
    </div>
  );
}

interface PhoneAvatarSelectionProps {
  playerName: string | undefined;
  selected: AvatarClass;
  onSelect: (avatarClass: AvatarClass) => void;
  onConfirm: () => void;
  /** Only when changing character: go back without a change. */
  onCancel?: () => void;
}

/** Every class in view; only the picked class's details scroll. */
function PhoneAvatarSelection({ playerName, selected, onSelect, onConfirm, onCancel }: PhoneAvatarSelectionProps) {
  const { getMasteryForClass } = useClassMastery();
  const detailsRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  usePhoneToastArea(detailsRef);
  usePillBar(barRef);

  const pick = (avatarClass: AvatarClass) => {
    onSelect(avatarClass);
    // A new class starts at its picture.
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  };

  return (
    <div className="phone-avatar" data-phone-shell>
      <p className="phone-avatar-welcome truncate">{onCancel ? 'Change character' : `Welcome, ${playerName}`}</p>
      <div className="phone-avatar-details" ref={detailsRef}>
        <div className="phone-avatar-scroll" ref={scrollRef} data-testid="avatar-details">
          <CharacterDetailsPanel selectedClass={selected} />
          <MasteryProgressBar avatarClass={selected} />
        </div>
      </div>
      <div className="phone-avatar-grid-area">
        <AvatarGrid
          value={selected}
          onValueChange={pick}
          getTier={(avatarClass) => getMasteryForClass(avatarClass)?.currentTier}
        />
      </div>
      <div ref={barRef} className="phone-bar phone-avatar-bar" style={PHONE_PILL_PADDING}>
        {/* The marked box is the bar's content; its background also fills the safe areas. */}
        <div className="phone-avatar-bar-content" data-testid="phone-bar">
          {onCancel && (
            <RetroButton variant="secondary" onClick={onCancel} className="phone-focus phone-avatar-confirm">
              Cancel
            </RetroButton>
          )}
          <RetroButton
            onClick={onConfirm}
            className="phone-primary phone-focus phone-avatar-confirm"
            data-hint-target="avatar-confirm"
          >
            {onCancel ? 'Confirm' : 'Confirm Avatar'}
          </RetroButton>
        </div>
      </div>
    </div>
  );
}
