const kanaRows = [
  ["あ行", "ぁあぃいぅうぇえぉおゔ"],
  ["か行", "かがきぎくぐけげこごゕゖ"],
  ["さ行", "さざしじすずせぜそぞ"],
  ["た行", "ただちぢっつづてでとど"],
  ["な行", "なにぬねの"],
  ["は行", "はばぱひびぴふぶぷへべぺほぼぽ"],
  ["ま行", "まみむめも"],
  ["や行", "ゃやゅゆょよ"],
  ["ら行", "らりるれろ"],
  ["わ行", "ゎわゐゑをん"]
] as const;

export function groupByYomi<T extends { id: number; yomi: string | null }>(items: T[]) {
  const groups = kanaRows.map(([label]) => ({ label, items: [] as T[] }));
  const unknown = { label: "読み不明", items: [] as T[] };

  for (const item of items) {
    const yomi = item.yomi?.normalize("NFC");
    // Validate the entire reading, including whitespace and non-hiragana suffixes.
    const row = yomi && /^[ぁ-ゖ]+$/u.test(yomi)
      ? kanaRows.findIndex(([, kana]) => kana.includes(yomi[0]))
      : -1;
    (row >= 0 ? groups[row] : unknown).items.push(item);
  }

  const collator = new Intl.Collator("ja", { sensitivity: "variant" });
  for (const group of groups) {
    group.items.sort((a, b) =>
      collator.compare(a.yomi!.normalize("NFC"), b.yomi!.normalize("NFC")) || a.id - b.id
    );
  }
  unknown.items.sort((a, b) => a.id - b.id);

  return [...groups, unknown].filter((group) => group.items.length > 0);
}
