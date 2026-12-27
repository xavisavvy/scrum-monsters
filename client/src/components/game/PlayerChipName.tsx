/**
 * A long name truncates, but a same-name join's " (2)" suffix stays visible:
 * it is the only thing that tells the two players apart (55.1 S2).
 * `className` sets the name's maximum width.
 */
export function PlayerChipName({ name, className = 'max-w-[80px]' }: { name: string; className?: string }) {
  const match = /^(.*\S) (\(\d+\))$/.exec(name);
  if (!match) return <span className={`truncate ${className}`}>{name}</span>;
  return (
    <span className="flex items-baseline min-w-0" title={name}>
      <span className={`truncate ${className}`}>{match[1]}</span>
      <span className="flex-shrink-0 ml-1">{match[2]}</span>
    </span>
  );
}
