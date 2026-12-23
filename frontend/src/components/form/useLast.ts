import { useState } from 'react';

/** The last value that was there: what a part that is folding away still shows. */
export function useLast<T>(value: T, there: boolean): T {
  const [last, setLast] = useState(value);
  if (there && last !== value) setLast(value);
  return there ? value : last;
}
