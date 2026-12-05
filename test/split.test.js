const test = require("node:test");
const assert = require("node:assert");
const { computeSplit } = require("../www/split.js");

const people = [
  { id: "a", name: "Ann", tipPct: 20 },
  { id: "b", name: "Bob", tipPct: 15 },
  { id: "c", name: "Cat", tipPct: 18 },
];
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);
const owed = (r) => r.people.map((p) => p.total);

test("matches original_main.py formula (tip on pre-tax, tax proportional)", () => {
  const items = [
    { name: "Burger", price: 15, sharedBy: ["a"] },
    { name: "Nachos", price: 12, sharedBy: ["a", "b", "c"] },
    { name: "Salad", price: 10, sharedBy: ["b", "c"] },
  ];
  const r = computeSplit({ people, items, tax: { mode: "amount", value: 3.7 }, tipOnPreTax: true });
  assert.deepStrictEqual(owed(r), [24.7, 11.25, 11.52]);
  close(r.totals.subtotal, 37);
  close(r.totals.grand, 47.47);
});

test("intermediate values stay unrounded; only the total owed is rounded", () => {
  const items = [{ name: "Pizza", price: 10, sharedBy: ["a", "b", "c"] }];
  const r = computeSplit({ people, items, tax: { mode: "amount", value: 1 }, tipOnPreTax: true });
  const bob = r.people[1];
  close(bob.subtotal, 10 / 3);
  close(bob.tax, 1 / 3);
  close(bob.tip, (10 / 3) * 0.15);
  close(bob.exactTotal, 10 / 3 + 1 / 3 + 0.5);
  assert.strictEqual(bob.total, 4.17);
});

test("user test case: rounding only on each person's final total", () => {
  const abc = [
    { id: "a", name: "a", tipPct: 18 },
    { id: "b", name: "b", tipPct: 18 },
    { id: "c", name: "c", tipPct: 20 },
  ];
  const items = [
    { name: "app", price: 16, sharedBy: ["a", "b"] },
    { name: "meal1", price: 15, sharedBy: ["a"] },
    { name: "meal2", price: 12, sharedBy: ["b"] },
    { name: "meal3", price: 19, sharedBy: ["c"] },
  ];
  const r = computeSplit({ people: abc, items, tax: { mode: "amount", value: 4.65 }, tipOnPreTax: true });
  assert.deepStrictEqual(owed(r), [28.86, 25.1, 24.23]);
  close(r.totals.grand, 78.19);
});

test("unassigned items are split among everyone instead of crashing", () => {
  const items = [{ name: "Wine", price: 30, sharedBy: [] }];
  const r = computeSplit({ people, items, tax: { mode: "percent", value: 10 }, tipOnPreTax: true });
  assert.deepStrictEqual(r.unassigned, ["Wine"]);
  r.people.forEach((p) => close(p.subtotal, 10));
  close(r.totals.tax, 3);
});

test("person who ordered nothing owes nothing", () => {
  const items = [{ name: "Steak", price: 40, sharedBy: ["a"] }];
  const r = computeSplit({ people, items, tax: { mode: "amount", value: 4 }, tipOnPreTax: true });
  assert.deepStrictEqual(owed(r), [52, 0, 0]);
});

test("tip on post-tax amount", () => {
  const items = [{ name: "Steak", price: 100, sharedBy: ["a"] }];
  const r = computeSplit({ people: [people[0]], items, tax: { mode: "percent", value: 10 }, tipOnPreTax: false });
  close(r.people[0].tip, 22);
});
