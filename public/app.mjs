import { applyNote, emptyOrder, products, replay } from "./order.mjs";
import { scenarios } from "./fixtures.mjs";
import { transcribeAudio } from "./transcription.mjs";

const get = (id) => document.getElementById(id);
const select = get("scenario");
const next = get("apply-next");
const noteList = get("notes");
const notice = get("notice");
const form = get("custom-note");
const filePicker = get("attachment");
const transcriptField = get("transcript");
const transcribe = get("transcribe");
const transcriptionStatus = get("transcription-status");
const attachments = [];
let scenario = scenarios[0];
let cursor = 3;
let order = replay(scenario.notes.slice(0, cursor));
let customId = 0;

function element(tag, className = "", value = "") {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value) node.textContent = value;
  return node;
}

function noteLink(noteId, copy) {
  const link = element("a", "source-link", copy);
  link.href = `#note-${noteId}`;
  return link;
}

function quantityLabel(line) {
  if (!line) return "—";
  return `${line.quantity} ${line.unit}${line.quantity === 1 ? "" : "s"}`;
}

function renderNote(note, index) {
  const item = element("li", `note-card note-${note.outcome}`);
  item.id = `note-${note.id}`;
  item.tabIndex = -1;
  const heading = element("div", "note-heading");
  heading.append(element("span", "note-number", `Note ${index + 1}`));
  const state = note.outcome === "review" ? "Needs clarification" : "Applied";
  heading.append(element("span", `chip ${note.outcome === "review" ? "warning" : "success"}`, state));
  item.append(heading, element("blockquote", "transcript", `“${note.transcript}”`));
  if (note.audio) {
    const audio = element("audio");
    audio.controls = true;
    audio.preload = "metadata";
    audio.src = note.audio;
    audio.setAttribute("aria-label", `Play note ${index + 1}`);
    item.append(audio);
  }
  return item;
}

function renderOrder(reviews) {
  const chip = get("order-status");
  chip.textContent = reviews.length ? "Review needed" : "Draft";
  chip.className = `chip ${reviews.length ? "warning" : "success"}`;
  const lines = Object.values(order.lines);
  if (!lines.length) {
    get("order").replaceChildren(element("p", "empty", "Apply a note to add items to the draft."));
    return;
  }
  const table = element("table", "order-table");
  const header = table.createTHead().insertRow();
  for (const text of ["Item", "Quantity", "Source"]) {
    const cell = element("th", "", text);
    cell.scope = "col";
    header.append(cell);
  }
  const body = table.createTBody();
  for (const line of lines) {
    const row = body.insertRow();
    row.insertCell().textContent = products[line.productId].name;
    row.insertCell().textContent = quantityLabel(line);
    row.insertCell().append(noteLink(line.noteId, `Note ${order.notes.findIndex(({ id }) => id === line.noteId) + 1}`));
  }
  get("order").replaceChildren(table);
}

function renderHistory() {
  const contents = [...order.history].reverse().map((change) => {
    const item = element("li", "history-row");
    const label = element("div", "history-item");
    label.append(element("strong", "", products[change.productId].name));
    label.append(noteLink(change.noteId, `Note ${order.notes.findIndex(({ id }) => id === change.noteId) + 1}`));
    const transition = element("div", "transition");
    transition.append(element("span", "old-value", quantityLabel(change.before)), element("span", "arrow", "→"));
    transition.append(element("strong", change.after ? "" : "cancelled", change.after ? quantityLabel(change.after) : "Cancelled"));
    item.append(label, transition);
    return item;
  });
  const list = get("history");
  list.replaceChildren(...contents);
  if (!contents.length) list.append(element("li", "empty", "No changes yet."));
}

function render() {
  get("scenario-description").textContent = scenario.description;
  get("notes-progress").textContent = `${cursor} / ${scenario.notes.length}`;
  next.disabled = cursor >= scenario.notes.length;
  noteList.replaceChildren(...order.notes.map(renderNote));
  if (!order.notes.length) noteList.append(element("li", "empty", "Apply the first note to start the example."));
  const reviews = order.notes.filter(({ outcome }) => outcome === "review");
  get("review-panel").hidden = reviews.length === 0;
  get("reviews").replaceChildren(...reviews.map((note) => {
    const detail = element("li");
    detail.append(document.createTextNode(`${note.reason} `), noteLink(note.id, "View note"));
    return detail;
  }));
  renderOrder(reviews);
  renderHistory();
}

function handleNote(note) {
  const result = applyNote(order, note);
  order = result.order;
  notice.textContent = ({ applied: "Note applied.", review: "Note held for review. The order is unchanged.", duplicate: "Repeated note ignored." })[result.outcome];
  render();
}

function reset() {
  for (const url of attachments.splice(0)) URL.revokeObjectURL(url);
  form.reset();
  transcribe.disabled = true;
  transcriptionStatus.textContent = "";
  cursor = 0;
  order = emptyOrder();
  notice.textContent = "Example reset.";
  render();
}

for (const [index, example] of scenarios.entries()) {
  const option = element("option", "", example.name);
  option.value = String(index);
  select.append(option);
}

select.addEventListener("change", () => {
  scenario = scenarios[Number(select.value)];
  reset();
});
next.addEventListener("click", () => {
  if (cursor < scenario.notes.length) handleNote(scenario.notes[cursor++]);
});
get("reset").addEventListener("click", reset);
filePicker.addEventListener("change", () => {
  transcribe.disabled = filePicker.files.length === 0;
  transcriptField.value = "";
  transcriptionStatus.textContent = "";
});
transcribe.addEventListener("click", async () => {
  const file = filePicker.files[0];
  if (!file) return;
  transcriptField.value = "";
  for (const control of [filePicker, transcriptField, transcribe, get("apply-transcript"), select, next, get("reset")]) {
    control.disabled = true;
  }
  try {
    const text = await transcribeAudio(file, (message) => { transcriptionStatus.textContent = message; });
    transcriptField.value = text;
    transcriptionStatus.textContent = "Transcript ready. Review and edit it before applying the note.";
  } catch (error) {
    transcriptionStatus.textContent = error.message || "Audio transcription failed. You can enter a transcript manually.";
  } finally {
    for (const control of [filePicker, transcriptField, transcribe, get("apply-transcript"), select, get("reset")]) {
      control.disabled = false;
    }
    next.disabled = cursor >= scenario.notes.length;
  }
});
form.addEventListener("submit", (event) => {
  event.preventDefault();
  const transcript = transcriptField.value.trim();
  const file = filePicker.files[0];
  if (!transcript) return;
  if (file && file.size > 20 * 1024 * 1024) {
    transcriptionStatus.textContent = "Choose a file under 20 MiB or remove the attachment.";
    return;
  }
  const audio = file ? URL.createObjectURL(file) : null;
  if (audio) attachments.push(audio);
  handleNote({ id: `custom-${++customId}`, transcript, audio });
  form.reset();
  transcribe.disabled = true;
  transcriptionStatus.textContent = "";
});

render();
