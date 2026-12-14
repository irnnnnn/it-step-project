function fold(text) {
  return text.toLowerCase().normalize('NFC').replace(/[’']/gu, '').replace(/[^\p{L}\d]+/gu, ' ').trim();
}

function similarity(left, right) {
  const a = fold(left), b = fold(right);
  if (!a || !b) return 0;
  const distances = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = distances[0];
    distances[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const above = distances[j];
      distances[j] = Math.min(above + 1, distances[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return 1 - distances[b.length] / Math.max(a.length, b.length);
}

// Align only convincing pairs. A printed total alone never proves which item was found.
export function matchReceiptRows(gold, products) {
  const possible = [];
  gold.forEach((expected, target) => products.forEach((actual, found) => {
    const name = similarity(expected.label, actual.name);
    const id = expected.product === actual.product || expected.product === actual.lexicalId;
    if (name < 0.57 && !id) return;
    const score = name + (id ? 0.9 : 0) + (expected.total === actual.total ? 0.5 : 0);
    possible.push({ target, found, name, score });
  }));
  const seen = new Set(), assigned = new Set();
  return possible.sort((a, b) => b.score - a.score).filter(({ target, found }) => {
    if (seen.has(target) || assigned.has(found)) return false;
    seen.add(target);
    assigned.add(found);
    return true;
  });
}

export function evaluateReceiptPhoto(sample, outcome, condition) {
  const matched = matchReceiptRows(sample.gold, outcome.products);
  const correct = (actual, expected, field) => actual[field] === expected[field];
  const aligns = (actual, expected) => {
    if (actual.unit === 'g' && expected.unit === 'kg') return actual.amount / 1000 === expected.amount;
    return correct(actual, expected, 'unit') && correct(actual, expected, 'amount');
  };
  const count = (predicate) => matched.filter(({ target, found, name }) => predicate(outcome.products[found], sample.gold[target], name)).length;
  const matchedByIndex = new Map(matched.map(({ found, target }) => [found, sample.gold[target]]));
  const nameLetters = (text) => text.replace(/[^\p{L} ]/gu, '').trim().split(/\s+/u);
  const rawLines = outcome.text.split('\n').map(nameLetters);
  const rawPairs = [];
  sample.gold.forEach(({ label }, target) => {
    const expected = nameLetters(label);
    rawLines.forEach((words, found) => {
      if (words[0].length < 3) return;
      const next = rawLines[found + 1] ?? [];
      const joined = words.length < expected.length ? [...words, ...next] : words;
      const score = similarity(expected.join(' '), joined.slice(0, expected.length).join(' '));
      if (score >= 0.62) rawPairs.push({ target, found, score });
    });
  });
  const rawTargets = new Set(), rawFound = new Set();
  for (const pair of rawPairs.sort((a, b) => b.score - a.score)) {
    if (rawTargets.has(pair.target) || rawFound.has(pair.found)) continue;
    rawTargets.add(pair.target);
    rawFound.add(pair.found);
  }
  return {
    expected: sample.gold.length,
    rawNameCoverage: rawTargets.size,
    found: matched.length,
    exactNames: count((_actual, _expected, score) => score === 1),
    pieceCounts: count((actual, expected) => expected.unit === 'pcs' && aligns(actual, expected)),
    pieceExpected: sample.gold.filter(({ unit }) => unit === 'pcs').length,
    correctWeights: count((actual, expected) => expected.unit === 'kg' && aligns(actual, expected)),
    weightExpected: sample.gold.filter(({ unit }) => unit === 'kg').length,
    correctPrices: count((actual, expected) => correct(actual, expected, 'total')),
    correctIds: count((actual, expected) => correct(actual, expected, 'product')),
    falseProducts: outcome.products.length - matched.length,
    selected: outcome.products.filter(({ auto }) => auto).length,
    wrongSelected: outcome.products.filter((item, index) => {
      if (!item.auto) return false;
      const expected = matchedByIndex.get(index);
      return !expected || expected.product !== item.product || !aligns(item, expected) || expected.total !== item.total;
    }).length,
    storeOk: outcome.store === (condition === 'cropped' ? null : sample.shop),
    dateOk: outcome.date === (condition === 'cropped' ? null : sample.date),
    totalOk: outcome.total === (condition === 'cropped' ? null : sample.total),
  };
}
