import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { applyNote, emptyOrder, replay } from "../public/order.mjs";
import { demoNotes, scenarios } from "../public/fixtures.mjs";
import { createDemoServer } from "../server.mjs";

const summary = (order) => Object.fromEntries(Object.entries(order.lines).map(([key, line]) => [key, line.quantity]));

for (const scenario of scenarios) {
  test(scenario.name, () => {
    const order = replay(scenario.notes);
    assert.deepEqual(summary(order), scenario.expected);
    assert.deepEqual(order.notes.filter(({ outcome }) => outcome === "review").map(({ id }) => id), scenario.review);
    assert.equal(order.history.filter(({ kind }) => kind === "cancel").length, scenario.cancellations);
  });
}

test("source and before values survive corrections and cancellations", () => {
  const order = replay(demoNotes);
  assert.equal(order.lines.juice.noteId, "demo-2");
  assert.deepEqual(order.history.find((change) => change.noteId === "demo-3"), {
    kind: "cancel", productId: "soda", noteId: "demo-3",
    before: { productId: "soda", quantity: 4, unit: "case", noteId: "demo-1" }, after: null,
  });
});

test("holding one clause rolls back every edit in that note", () => {
  const order = replay(demoNotes.slice(0, 1));
  const result = applyNote(order, { id: "ambiguous", transcript: "Cancel soda. Set juice to ten bags." });
  assert.equal(result.outcome, "review");
  assert.equal(result.order.lines, order.lines);
  assert.equal(result.order.history, order.history);
});

test("conflicting duplicate note IDs never change state", () => {
  const order = replay(demoNotes.slice(0, 1));
  const result = applyNote(order, { id: demoNotes[0].id, transcript: "Set juice to 99." });
  assert.equal(result.outcome, "duplicate");
  assert.equal(result.order, order);
});

test("a unitless quantity for a new product requires review", () => {
  const { order, outcome } = applyNote(emptyOrder(), { id: "new", transcript: "Set mango juice to two." });
  assert.equal(outcome, "review");
  assert.deepEqual(order.lines, {});
});

test("explicit Devanagari instructions retain their source text", () => {
  const transcript = "जूस १५ कर दो। सोडा सेम।";
  const order = replay([demoNotes[0], { id: "local-asr", transcript }]);
  assert.deepEqual(summary(order), { juice: 15, soda: 4 });
  assert.equal(order.notes[1].transcript, transcript);
});

test("an unrecognized Devanagari product is never guessed during a cancellation", () => {
  const order = replay(demoNotes.slice(0, 1));
  const result = applyNote(order, { id: "local-asr", transcript: "अख्छोली सूरा कैंसल कर दो।" });
  assert.equal(result.outcome, "review");
  assert.equal(result.order.lines, order.lines);
});

test("serves the browser app and only its published assets", async (t) => {
  const server = createDemoServer().listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const origin = `http://127.0.0.1:${server.address().port}`;
  const html = await fetch(origin);
  assert.equal(html.status, 200);
  assert.match(await html.text(), /Voice-order review/u);
  const css = await fetch(`${origin}/styles.css`, { method: "HEAD" });
  assert.match(css.headers.get("content-type"), /text\/css/u);
  assert.equal((await fetch(`${origin}/package.json`)).status, 404);
  for (const note of demoNotes) {
    const url = new URL(note.audio, origin);
    const head = await fetch(url, { method: "HEAD" });
    assert.equal(head.status, 200);
    assert.equal(head.headers.get("content-type"), "audio/wav");
    assert.equal((await head.arrayBuffer()).byteLength, 0);
    const response = await fetch(url);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "audio/wav");
    const audio = Buffer.from(await response.arrayBuffer());
    assert.equal(audio.length, Number(head.headers.get("content-length")));
    assert.ok(audio.length > 44);
    assert.equal(audio.toString("ascii", 0, 4), "RIFF");
    assert.equal(audio.toString("ascii", 8, 12), "WAVE");
  }
});
