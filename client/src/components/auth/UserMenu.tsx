import { useRef, useState } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useAuth } from "@/lib/stores/useAuth";
import { User, LogOut, BarChart3 } from "lucide-react";

export function UserMenu() {
  const { user, stats, login, logout, isLoading, providersConfigured } = useAuth();
  const [showStatsDialog, setShowStatsDialog] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // Get initials for avatar fallback
  const getInitials = () => {
    if (user?.displayName) {
      return user.displayName
        .split(" ")
        .map((n) => n[0])
        .join("")
        .toUpperCase()
        .slice(0, 2);
    }
    if (user?.username) {
      return user.username.slice(0, 2).toUpperCase();
    }
    return "??";
  };

  // If not logged in, gate Sign In on confirmed-configured providers.
  // While providers query is in flight (null) or auth0 is unconfigured (false),
  // render NOTHING — no flash, no broken button. Fail-closed per CONTEXT.
  if (!user) {
    if (isLoading || providersConfigured === null || providersConfigured === false) {
      return null;
    }
    return (
      <Button
        variant="outline"
        size="sm"
        onClick={login}
        className="gap-2"
      >
        <User className="h-4 w-4" />
        Sign In
      </Button>
    );
  }

  // Logged in user menu
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button ref={triggerRef} variant="ghost" aria-label="Account menu" className="relative h-11 w-11 rounded-full p-0">
            <Avatar className="h-9 w-9">
              <AvatarImage src={user.avatarUrl || undefined} alt={user.displayName || user.username} />
              <AvatarFallback>{getInitials()}</AvatarFallback>
            </Avatar>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="z-[110] w-72 border-2 border-[--jrpg-panel-border] bg-[--jrpg-panel-bg] text-white" align="end" forceMount>
          <DropdownMenuLabel className="font-normal">
            <div className="flex min-w-0 flex-col space-y-2">
              <p className="break-words text-sm font-medium leading-snug">
                {user.displayName || user.username}
              </p>
              {user.email && (
                <p className="break-all text-xs leading-snug text-muted-foreground">
                  {user.email}
                </p>
              )}
            </div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setShowStatsDialog(true)}>
            <BarChart3 className="mr-2 h-4 w-4" />
            <span>Stats</span>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={logout} disabled={isLoading}>
            <LogOut className="mr-2 h-4 w-4" />
            <span>Log out</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Stats Dialog */}
      <Dialog open={showStatsDialog} onOpenChange={setShowStatsDialog}>
        <DialogContent
          size="lg"
          onCloseAutoFocus={(e) => {
            // The menu item that opened this is gone by now.
            e.preventDefault();
            triggerRef.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>Your Stats</DialogTitle>
            <DialogDescription>
              Your Scrum Monsters gameplay statistics
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            {stats ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                <StatItem label="Games Played" value={stats.gamesPlayed} />
                <StatItem label="Tickets Estimated" value={stats.ticketsEstimated} />
                <StatItem label="Bosses Defeated" value={stats.bossesDefeated} />
                <StatItem
                  label="Accuracy"
                  value={`${Math.round((stats.accuracyScore || 0) * 100)}%`}
                />
                <StatItem label="Total Damage" value={stats.totalDamageDealt} />
                <StatItem label="Total Healing" value={stats.totalHealing} />
                <StatItem label="Revives" value={stats.revivesPerformed} />
              </div>
            ) : (
              <p className="text-sm text-muted-foreground text-center">
                No stats available yet. Play some games!
              </p>
            )}
          </DialogBody>
        </DialogContent>
      </Dialog>
    </>
  );
}

function StatItem({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="flex min-w-0 flex-col justify-between gap-2 rounded border border-[--jrpg-panel-border] bg-black/20 p-3">
      <span className="text-xs leading-snug text-gray-300">{label}</span>
      <span className="break-all text-base font-bold">{value}</span>
    </div>
  );
}
