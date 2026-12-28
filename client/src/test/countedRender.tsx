import { memo, Profiler, type ComponentType, type JSX } from 'react';

/** `Real` inside a Profiler that adds up its commits under `keyOf(props)`. */
export function counted<P extends object>(
  counts: Record<string, number>,
  Real: ComponentType<P>,
  keyOf: (props: P) => string,
) {
  return memo(function Counted(props: P) {
    const key = keyOf(props);
    return (
      <Profiler id={key} onRender={() => { counts[key] = (counts[key] ?? 0) + 1; }}>
        <Real {...(props as P & JSX.IntrinsicAttributes)} />
      </Profiler>
    );
  });
}
