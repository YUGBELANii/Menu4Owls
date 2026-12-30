export type MenuSearchProduct = {
  name: string;
  category?: string | null;
  description?: string | null;
};

const EMOJI_TERMS: Record<string, string[]> = {
  "🍕": ["pizza"],
  "🍔": ["burger", "hamburger"],
  "🧀": ["cheese"],
  "🥤": ["beverage", "drink", "soda", "cold drink"],
  "☕": ["coffee", "tea", "hot drink"],
  "🍟": ["fries", "french fries", "potato"],
  "🌶️": ["spicy", "chilli", "chili", "hot"],
  "🌶": ["spicy", "chilli", "chili", "hot"],
  "🍗": ["chicken"],
  "🍰": ["cake", "dessert"],
  "🍫": ["chocolate", "dessert"],
  "🍦": ["ice cream", "dessert"],
  "🥪": ["sandwich"],
  "🍜": ["noodles", "maggi"],
  "🍝": ["pasta"],
  "🍞": ["bread", "sandwich"],
};

const TEXT_SYNONYMS: Record<string, string[]> = {
  "soda": ["soda", "beverage", "drink", "cola"],
  "beverage": ["beverage", "drink", "soda", "juice"],
  "drinks": ["drink", "beverage", "soda", "juice"],
  "fries": ["fries", "french fries", "potato"],
  "burger": ["burger", "hamburger"],
  "burgers": ["burger", "hamburger"],
  "noodles": ["noodles", "maggi"],
  "maggi": ["maggi", "noodles"],
  "dessert": ["dessert", "cake", "chocolate", "ice cream"],
};

function normalise(value: string) {
  return value.toLocaleLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function editDistanceAtMostTwo(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const value = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      current[j] = value;
      rowMin = Math.min(rowMin, value);
    }
    if (rowMin > 2) return 3;
    previous = current;
  }
  return previous[b.length];
}

function conceptMatches(terms: string[], haystack: string, words: string[]) {
  return terms.some((term) => {
    const normalizedTerm = normalise(term);
    if (!normalizedTerm) return false;
    if (haystack.includes(normalizedTerm)) return true;
    // Fuzzy matching is intentionally limited to individual words to avoid
    // surprising matches on short queries or unrelated menu items.
    return normalizedTerm.length >= 4 && words.some((word) =>
      word.length >= 4 && editDistanceAtMostTwo(normalizedTerm, word) <= (normalizedTerm.length >= 7 ? 2 : 1)
    );
  });
}

/**
 * Match text and emoji queries against product name, category and description.
 * Multiple emoji/text concepts are ANDed, so 🍕🧀 finds cheese pizzas rather
 * than every pizza or every cheese item.
 */
export function matchesMenuSearch(product: MenuSearchProduct, rawQuery: string): boolean {
  const query = rawQuery.trim();
  if (!query) return true;

  const searchable = normalise([product.name, product.category || "", product.description || ""].join(" "));
  const words = searchable.split(" ").filter(Boolean);
  const concepts: string[][] = [];
  let remaining = query;

  for (const [emoji, terms] of Object.entries(EMOJI_TERMS)) {
    if (remaining.includes(emoji)) {
      concepts.push(terms);
      remaining = remaining.split(emoji).join(" ");
    }
  }

  const textTokens = normalise(remaining).split(" ").filter(Boolean);
  for (const token of textTokens) {
    concepts.push(TEXT_SYNONYMS[token] || [token]);
  }

  return concepts.every((concept) => conceptMatches(concept, searchable, words));
}
