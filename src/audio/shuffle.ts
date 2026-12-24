/**
 * Deals 0 … count - 1 in a random order, then again in a new one, forever: everything comes round
 * before anything repeats, and nothing plays twice running.
 */
export function shuffler(count: number, random: () => number = Math.random): () => number {
  let deck: number[] = [];
  let last = -1;
  return () => {
    if (deck.length === 0) {
      deck = Array.from({ length: count }, (_, i) => i);
      for (let i = count - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
      // Dealt from the end.
      if (count > 1 && deck[count - 1] === last) [deck[0], deck[count - 1]] = [deck[count - 1], deck[0]];
    }
    last = deck.pop()!;
    return last;
  };
}
