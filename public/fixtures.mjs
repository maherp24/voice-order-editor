export const demoNotes = [
  { id: "demo-1", transcript: "Send twenty cartons of mango juice and four cases of soda.", audio: "./audio/note-1.wav" },
  { id: "demo-2", transcript: "Juice pandrah kar do. Soda same.", audio: "./audio/note-2.wav" },
  { id: "demo-3", transcript: "Actually soda cancel kar do.", audio: "./audio/note-3.wav" },
  { id: "demo-4", transcript: "Make that five.", audio: "./audio/note-4.wav" },
];

const note = (id, transcript) => ({ id, transcript });

export const scenarios = [
  {
    name: "Corrections",
    description: "Three notes change one order. A fourth needs clarification.",
    notes: demoNotes,
    expected: { juice: 15 },
    cancellations: 1,
    review: ["demo-4"],
  },
  {
    name: "Add or replace",
    description: "An addition and a replacement can sound similar.",
    notes: [note("add-1", "Send 10 cartons of mango juice."), note("add-2", "Add five cartons of juice."), note("add-3", "Set mango juice to twelve.")],
    expected: { juice: 12 },
    cancellations: 0,
    review: [],
  },
  {
    name: "Conflicting units",
    description: "A new note refers to the wrong packaging unit.",
    notes: [note("unit-1", "Send 2 bags of rice."), note("unit-2", "Set chawal to four cases.")],
    expected: { rice: 2 },
    cancellations: 0,
    review: ["unit-2"],
  },
  {
    name: "Repeated note",
    description: "A forwarded note arrives twice with the same ID.",
    notes: [note("repeat-1", "Send two cases of soda."), note("repeat-2", "Add two cases of soda."), note("repeat-2", "Add two cases of soda.")],
    expected: { soda: 4 },
    cancellations: 0,
    review: [],
  },
  {
    name: "Hinglish edit",
    description: "A cumulative total is revised in a mixed-language note.",
    notes: [note("mixed-1", "Send bees cartons of mango juice aur do cases of soda."), note("mixed-2", "Juice das kar do. Soda cancel kar do.")],
    expected: { juice: 10 },
    cancellations: 1,
    review: [],
  },
  {
    name: "Mixed certainty",
    description: "A note with one clear clause and one vague clause is held together.",
    notes: [note("atomic-1", "Send six bags of rice and four cases of soda."), note("atomic-2", "Cancel soda. Make that five.")],
    expected: { rice: 6, soda: 4 },
    cancellations: 0,
    review: ["atomic-2"],
  },
  {
    name: "Single voice note",
    description: "A complete standalone note should work without any history.",
    notes: [note("single-1", "Send four cases of soda.")],
    expected: { soda: 4 },
    cancellations: 0,
    review: [],
  },
];
