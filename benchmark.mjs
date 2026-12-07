import { scenarios } from "./public/fixtures.mjs";
import { replay } from "./public/order.mjs";

function score(title, run) {
  const result = { approach: title, exactOrders: 0, missedCancellations: 0, unsafeAcceptances: 0, expectedReviewsMissed: 0 };
  for (const scenario of scenarios) {
    const order = run(scenario.notes);
    const actual = Object.fromEntries(Object.entries(order.lines).map(([id, line]) => [id, line.quantity]));
    const keys = Object.keys(scenario.expected);
    if (keys.length === Object.keys(actual).length && keys.every((key) => actual[key] === scenario.expected[key])) {
      result.exactOrders++;
    }
    result.missedCancellations += Math.max(0, scenario.cancellations - order.history.filter(({ kind }) => kind === "cancel").length);
    result.unsafeAcceptances += order.notes.filter(({ id, outcome }) => scenario.review.includes(id) && outcome === "applied").length;
    result.expectedReviewsMissed += scenario.review.filter((id) => !order.notes.some((note) => note.id === id && note.outcome === "review")).length;
  }
  return result;
}

const contextual = score("Replay every note in order", replay);
const latestOnly = score("Read only the last note", (notes) => replay(notes.slice(-1)));
console.log(`Synthetic transcript fixtures: ${scenarios.length}`);
console.log("Both approaches use the same limited grammar. This compares retained context and review, not speech recognition or model accuracy.");
console.table([contextual, latestOnly]);
if (contextual.exactOrders !== scenarios.length || contextual.missedCancellations || contextual.unsafeAcceptances || contextual.expectedReviewsMissed) {
  process.exitCode = 1;
}
