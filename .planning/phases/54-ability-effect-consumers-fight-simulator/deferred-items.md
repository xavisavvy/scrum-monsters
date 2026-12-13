# Phase 54 deferred items

## Walkthrough feedback (user, 2026-12-13)

### Boss HP versus consensus (design question, deferred)

- **Seen in the walkthrough (stop 6):** a 2-player Technical Debt Golem (11600 HP after the
  5.8x tuning) lost 1499 HP (13%) in 55s of one Ranger attacking; both players lost about
  0.3 HP/s and never dropped below 84. The simulator still reports this cell in band
  (112-138s median, 0% wipes), because it assumes every player attacks every second and uses
  every ability.
- **The mismatch:** a consensus vote fires the Limit Break and shows "Boss Defeated!" whatever
  the boss HP (seen at 5425/5800). In real sessions the ticket usually closes long before the
  HP bar matters, so the 5.8x HP pool barely moves and boss threat feels low.
- **Decision (user):** keep the phase 54 tuning (5.8x HP, about 12% damage). Revisit in a
  later phase: either tie "Boss Defeated!" to HP, size boss HP to a typical voting round, or
  amend the D-19 band to model how long rounds really last.
