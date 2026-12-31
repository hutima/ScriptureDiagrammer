/** A Swete document id without the data revision that older ids carried. */
export function stableSweteId(id: string): string {
  return id.replace(/(swete_\d{3}_\d+_)[a-f0-9]{12}_/g, '$1');
}

/** As above, also without a combined passage's selection hash, for matching. */
export function unhashedSweteId(id: string): string {
  const stable = stableSweteId(id);
  return stable.startsWith('passage_') ? stable.replace(/_[a-z0-9]+$/, '') : stable;
}
