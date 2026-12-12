import { Fragment } from "react";

/**
 * A headline from the dictionary with its one accent: the part between *asterisks* is set in the
 * italic of the display face. Text without asterisks comes out unchanged.
 */
export function Accent({ children }: { children: string }) {
  const parts = children.split("*");
  if (parts.length < 3) return <>{children}</>;
  return <>{parts.map((p, i) => (i % 2 ? <em key={i}>{p}</em> : <Fragment key={i}>{p}</Fragment>))}</>;
}

/** The same text without the marks, for labels and metadata. */
export const plain = (text: string) => text.replaceAll("*", "");
