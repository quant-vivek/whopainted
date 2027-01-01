/** Does `work` for every item, a few at a time. */
export async function pool(items, workers, work) {
  const queue = [...items.entries()];
  await Promise.all(Array.from({ length: workers }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) await work(next[1], next[0]);
  }));
}

/** Gives a function that runs what it is given, never more than `most` at the same time. */
export function limit(most) {
  let busy = 0;
  const waiting = [];
  return async (work) => {
    if (busy >= most) await new Promise((resolve) => { waiting.push(resolve); }); // takes over the place of whoever finished
    else busy += 1;
    try { return await work(); } finally { if (waiting.length > 0) waiting.shift()(); else busy -= 1; }
  };
}
