// Bill-splitting logic ported from original_main.py. Amounts are unrounded float dollars,
// except each person's final `total`, which is the only rounded value.
(function (root) {
  // toFixed rounds the exact stored float (like Python's round), unlike Math.round(x * 100).
  const round2 = (x) => Number(x.toFixed(2));

  function computeSplit({ people, items, tax, tipOnPreTax }) {
    const ids = people.map((p) => p.id);
    const sub = Object.fromEntries(ids.map((id) => [id, 0]));
    const breakdown = Object.fromEntries(ids.map((id) => [id, []]));
    const unassigned = [];
    let subtotal = 0;

    for (const item of items) {
      const price = Math.max(0, Number(item.price) || 0);
      if (!price) continue;
      subtotal += price;
      let sharers = (item.sharedBy || []).filter((id) => id in sub);
      if (!sharers.length) {
        unassigned.push(item.name || "Unnamed item");
        sharers = ids;
      }
      const share = price / sharers.length;
      for (const id of sharers) {
        sub[id] += share;
        breakdown[id].push({ name: item.name || "Unnamed item", amount: share, splitCount: sharers.length });
      }
    }

    if (!ids.length) {
      return { people: [], totals: { subtotal: 0, tax: 0, tip: 0, grand: 0 }, unassigned };
    }

    const taxValue = Math.max(0, Number(tax && tax.value) || 0);
    const taxTotal = tax && tax.mode === "percent" ? (subtotal * taxValue) / 100 : taxValue;

    const result = people.map((p) => {
      const tipPct = Math.max(0, Number(p.tipPct) || 0);
      const personTax = subtotal ? (sub[p.id] / subtotal) * taxTotal : taxTotal / ids.length;
      const tipFactor = 1 + tipPct / 100;
      // Same operation order as original_main.py, so float results match it bit-for-bit.
      const exactTotal = tipOnPreTax
        ? sub[p.id] * tipFactor + personTax
        : (sub[p.id] + personTax) * tipFactor;
      return {
        id: p.id,
        name: p.name,
        tipPct,
        items: breakdown[p.id],
        subtotal: sub[p.id],
        tax: personTax,
        tip: exactTotal - sub[p.id] - personTax,
        exactTotal,
        total: round2(exactTotal),
      };
    });

    return {
      people: result,
      totals: {
        subtotal,
        tax: taxTotal,
        tip: result.reduce((a, p) => a + p.tip, 0),
        grand: round2(result.reduce((a, p) => a + p.total, 0)),
      },
      unassigned,
    };
  }

  const api = { computeSplit, round2 };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.BillSplit = api;
})(this);
