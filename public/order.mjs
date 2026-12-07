const catalog = [
  { id: "juice", name: "Mango juice", aliases: ["mango juice", "juice"], unit: "carton" },
  { id: "soda", name: "Soda", aliases: ["soda"], unit: "case" },
  { id: "rice", name: "Rice", aliases: ["rice", "chawal"], unit: "bag" },
];

export const products = Object.fromEntries(catalog.map((product) => [product.id, product]));

const aliases = new Map(catalog.flatMap((product) => product.aliases.map((alias) => [alias, product])));
const words = {
  one: 1, ek: 1, two: 2, do: 2, three: 3, teen: 3, four: 4, chaar: 4,
  five: 5, paanch: 5, six: 6, chhe: 6, seven: 7, saat: 7, eight: 8, aath: 8,
  nine: 9, nau: 9, ten: 10, das: 10, twelve: 12, barah: 12, fifteen: 15,
  pandrah: 15, twenty: 20, bees: 20, fifty: 50, pachas: 50,
};

const devanagari = new Map(Object.entries({
  मैंगो: "mango", जूस: "juice", सोडा: "soda", चावल: "rice", और: "aur",
  कार्टन: "carton", केस: "case", बैग: "bag",
  एक: "ek", दो: "do", तीन: "teen", चार: "chaar", पाँच: "paanch", पांच: "paanch",
  छह: "chhe", सात: "saat", आठ: "aath", नौ: "nau", दस: "das", बारह: "barah",
  पंद्रह: "pandrah", पन्द्रह: "pandrah", बीस: "bees", पचास: "pachas",
  कर: "kar", कैंसल: "cancel", कैन्सल: "cancel", सेम: "same", टोटल: "total", ऐक्चुअली: "actually",
}));

const item = [...aliases.keys()].join("|");
const number = `[0-9]+|${Object.keys(words).join("|")}`;
const units = "cartons?|cases?|bags?";
const sampleGrammar = [
  { kind: "cancel", expression: new RegExp(`^(?:actually )?(?:cancel|remove|drop) (?<item>${item})$`, "u") },
  { kind: "cancel", expression: new RegExp(`^(?:actually )?(?<item>${item}) cancel(?: kar do)?$`, "u") },
  { kind: "keep", expression: new RegExp(`^(?<item>${item}) same$`, "u") },
  { kind: "add", expression: new RegExp(`^add (?<quantity>${number})(?: (?<unit>${units}))?(?: of)? (?<item>${item})$`, "u") },
  { kind: "set", expression: new RegExp(`^set (?<item>${item}) to (?<quantity>${number})(?: (?<unit>${units}))?$`, "u") },
  { kind: "set", expression: new RegExp(`^(?<item>${item}) (?<quantity>${number})(?: (?<unit>${units}))? (?:kar do|total)$`, "u") },
  { kind: "set", expression: new RegExp(`^(?:send |order )?(?<quantity>${number}) (?<unit>${units})(?: of)? (?<item>${item})$`, "u") },
];

export function parseNote(transcript) {
  // Only normalize recognized words. A near match is still held for review.
  const clauses = transcript.normalize("NFKC").toLowerCase().trim()
    .replace(/[०-९]/gu, (digit) => String(digit.codePointAt(0) - 0x0966))
    .replace(/[\p{Script=Devanagari}&&[\p{L}\p{M}]]+/gv, (word) => devanagari.get(word) ?? word)
    .split(/[,.;!?।॥]+|\s+(?:and|aur)\s+/u).map((clause) => clause.trim()).filter(Boolean);
  if (!clauses.length) return { reason: "This note has no order text." };

  const edits = [];
  for (const clause of clauses) {
    const rule = sampleGrammar.find(({ expression }) => expression.test(clause));
    if (!rule) return { reason: `Clarify “${clause}” with an item and an explicit change.` };
    const { item: alias, quantity, unit } = rule.expression.exec(clause).groups;
    const product = aliases.get(alias);
    if (rule.kind === "cancel" || rule.kind === "keep") {
      edits.push({ kind: rule.kind, productId: product.id });
      continue;
    }
    const value = Number.isNaN(Number(quantity)) ? words[quantity] : Number(quantity);
    if (!Number.isSafeInteger(value) || value < 1 || value > 10000) {
      return { reason: "Use a whole quantity from 1 to 10,000, or cancel the item explicitly." };
    }
    edits.push({ kind: rule.kind, productId: product.id, quantity: value, unit: unit?.replace(/s$/u, "") });
  }
  return { edits };
}

export function emptyOrder() {
  return { lines: {}, history: [], notes: [] };
}

export function applyNote(order, note) {
  if (order.notes.some(({ id }) => id === note.id)) return { order, outcome: "duplicate" };

  const hold = (reason) => ({
    order: { ...order, notes: [...order.notes, { ...note, outcome: "review", reason }] },
    outcome: "review",
  });
  const parsed = parseNote(note.transcript);
  if (parsed.reason) return hold(parsed.reason);

  const lines = { ...order.lines };
  const history = [...order.history];
  for (const edit of parsed.edits) {
    const product = products[edit.productId];
    const before = lines[edit.productId];
    if (edit.kind === "keep") {
      if (!before) return hold(`There is no active ${product.name.toLowerCase()} line to keep.`);
      continue;
    }
    if (edit.kind === "cancel") {
      if (!before) return hold(`There is no active ${product.name.toLowerCase()} line to cancel.`);
      delete lines[edit.productId];
      history.push({ kind: edit.kind, productId: product.id, before, after: null, noteId: note.id });
      continue;
    }

    const unit = edit.unit ?? before?.unit;
    if (unit !== product.unit) {
      return hold(`Confirm the ${product.name.toLowerCase()} unit. The catalog uses ${product.unit}s.`);
    }
    const quantity = edit.kind === "add" ? (before?.quantity ?? 0) + edit.quantity : edit.quantity;
    if (quantity > 10000) return hold(`Confirm the ${product.name.toLowerCase()} total. It exceeds the demo limit.`);
    const after = { productId: product.id, quantity, unit, noteId: note.id };
    lines[edit.productId] = after;
    history.push({ kind: edit.kind, productId: product.id, before: before ?? null, after, noteId: note.id });
  }

  return {
    order: { lines, history, notes: [...order.notes, { ...note, outcome: "applied" }] },
    outcome: "applied",
  };
}

export function replay(notes) {
  return notes.reduce((order, note) => applyNote(order, note).order, emptyOrder());
}
