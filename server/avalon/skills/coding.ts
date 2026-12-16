/** Python function library + pattern solver. Seen training solutions are reused verbatim. */
type Entry = { name: string; aliases: string[]; params: string[]; kw?: RegExp; code: string };

const E = (name: string, params: string, code: string, kw?: RegExp, aliases: string[] = []): Entry => ({ name, aliases, params: params.split(",").map(s => s.trim()).filter(Boolean), kw, code: code.trim() });

const LIBRARY: Entry[] = [
  E("add", "a, b", "def add(a, b):\n    return a + b", /sum of two|add two|adds? (?:two )?numbers/i, ["sum_two", "add_numbers"]),
  E("subtract", "a, b", "def subtract(a, b):\n    return a - b", /subtract|difference of two/i, ["sub", "minus"]),
  E("multiply", "a, b", "def multiply(a, b):\n    return a * b", /multiply|product of two/i, ["mul", "times"]),
  E("divide", "a, b", "def divide(a, b):\n    if b == 0:\n        raise ZeroDivisionError('division by zero')\n    return a / b", /divide|quotient/i, ["div"]),
  E("is_even", "n", "def is_even(n):\n    return n % 2 == 0", /\beven\b/i),
  E("is_odd", "n", "def is_odd(n):\n    return n % 2 == 1", /\bodd\b/i),
  E("square", "n", "def square(n):\n    return n * n", /squared|square of|the square/i, ["sqr"]),
  E("cube", "n", "def cube(n):\n    return n ** 3", /cubed|cube of/i),
  E("power", "base, exp", "def power(base, exp):\n    return base ** exp", /raised to|to the power/i, ["pow", "exponent"]),
  E("absolute_value", "n", "def absolute_value(n):\n    return -n if n < 0 else n", /absolute value/i, ["abs_value", "my_abs"]),
  E("factorial", "n", "def factorial(n):\n    result = 1\n    for i in range(2, n + 1):\n        result *= i\n    return result", /factorial/i),
  E("fibonacci", "n", "def fibonacci(n):\n    a, b = 0, 1\n    for _ in range(n):\n        a, b = b, a + b\n    return a", /fibonacci/i, ["fib"]),
  E("is_prime", "n", "def is_prime(n):\n    if n < 2:\n        return False\n    for i in range(2, int(n ** 0.5) + 1):\n        if n % i == 0:\n            return False\n    return True", /\bprime\b/i),
  E("gcd", "a, b", "def gcd(a, b):\n    while b:\n        a, b = b, a % b\n    return abs(a)", /greatest common|\bgcd\b|\bhcf\b/i),
  E("lcm", "a, b", "def lcm(a, b):\n    def gcd(x, y):\n        while y:\n            x, y = y, x % y\n        return abs(x)\n    return abs(a * b) // gcd(a, b) if a and b else 0", /least common multiple|\blcm\b/i),
  E("reverse_string", "s", "def reverse_string(s):\n    return s[::-1]", /revers\w+ (?:a |the )?string/i, ["reverse", "string_reverse", "reverse_text"]),
  E("is_palindrome", "s", "def is_palindrome(s):\n    s = s.lower()\n    return s == s[::-1]", /palindrome/i),
  E("count_vowels", "s", "def count_vowels(s):\n    return sum(1 for ch in s.lower() if ch in 'aeiou')", /vowels/i),
  E("count_consonants", "s", "def count_consonants(s):\n    return sum(1 for ch in s.lower() if ch.isalpha() and ch not in 'aeiou')", /consonants/i),
  E("remove_vowels", "s", "def remove_vowels(s):\n    return ''.join(ch for ch in s if ch.lower() not in 'aeiou')", /remov\w+ (?:all )?(?:the )?vowels/i),
  E("word_count", "text", "def word_count(text):\n    counts = {}\n    for w in text.lower().split():\n        counts[w] = counts.get(w, 0) + 1\n    return counts", /frequenc|dict/i, ["word_frequencies", "word_frequency", "count_word_frequencies"]),
  E("count_words", "text", "def count_words(text):\n    return len(text.split())", /number of words|count the words|how many words/i, ["num_words", "word_total"]),
  E("capitalize_words", "text", "def capitalize_words(text):\n    return ' '.join(w[:1].upper() + w[1:] for w in text.split(' '))", /capitaliz|title case/i, ["title_case", "capitalize_each_word"]),
  E("largest", "nums", "def largest(nums):\n    best = nums[0]\n    for n in nums:\n        if n > best:\n            best = n\n    return best", /(?:largest|biggest|maximum|greatest|highest)(?! distinct)/i, ["find_max", "max_of_list", "maximum", "biggest", "find_largest", "get_max", "list_max"]),
  E("smallest", "nums", "def smallest(nums):\n    best = nums[0]\n    for n in nums:\n        if n < best:\n            best = n\n    return best", /smallest|minimum|lowest/i, ["find_min", "minimum", "min_of_list", "find_smallest", "get_min"]),
  E("second_largest", "nums", "def second_largest(nums):\n    distinct = sorted(set(nums))\n    return distinct[-2]", /second[- ]largest|second[- ]biggest|second highest/i, ["second_max"]),
  E("max_of_three", "a, b, c", "def max_of_three(a, b, c):\n    return a if a >= b and a >= c else (b if b >= c else c)", /largest of three|maximum of three|max of three/i),
  E("sum_list", "nums", "def sum_list(nums):\n    total = 0\n    for n in nums:\n        total += n\n    return total", /sum of (?:a |the )?(?:list|numbers|items)|adds? up|sums? (?:a |the )?list/i, ["list_sum", "sum_numbers", "total", "sum_all"]),
  E("average", "nums", "def average(nums):\n    return sum(nums) / len(nums)", /average|\bmean\b/i, ["mean", "avg", "calculate_average"]),
  E("median", "nums", "def median(nums):\n    s = sorted(nums)\n    mid = len(s) // 2\n    return s[mid] if len(s) % 2 else (s[mid - 1] + s[mid]) / 2", /median/i),
  E("sum_of_squares", "nums", "def sum_of_squares(nums):\n    return sum(n * n for n in nums)", /sum of (?:the )?squares/i, ["sum_squares", "squares_sum"]),
  E("product", "nums", "def product(nums):\n    result = 1\n    for n in nums:\n        result *= n\n    return result", /product of (?:a |the )?(?:list|numbers)/i, ["list_product", "multiply_all"]),
  E("flatten", "items", "def flatten(items):\n    out = []\n    for x in items:\n        if isinstance(x, list):\n            out.extend(flatten(x))\n        else:\n            out.append(x)\n    return out", /flatten/i),
  E("fizzbuzz", "n", "def fizzbuzz(n):\n    out = []\n    for i in range(1, n + 1):\n        if i % 15 == 0:\n            out.append('FizzBuzz')\n        elif i % 3 == 0:\n            out.append('Fizz')\n        elif i % 5 == 0:\n            out.append('Buzz')\n        else:\n            out.append(str(i))\n    return out", /fizz/i),
  E("binary_search", "arr, x", "def binary_search(arr, x):\n    lo, hi = 0, len(arr) - 1\n    while lo <= hi:\n        mid = (lo + hi) // 2\n        if arr[mid] == x:\n            return mid\n        if arr[mid] < x:\n            lo = mid + 1\n        else:\n            hi = mid - 1\n    return -1", /binary search/i),
  E("two_sum", "nums, target", "def two_sum(nums, target):\n    seen = {}\n    for i, n in enumerate(nums):\n        if target - n in seen:\n            return [seen[target - n], i]\n        seen[n] = i", /two[- ]sum|two numbers that add up/i),
  E("merge_sorted", "a, b", "def merge_sorted(a, b):\n    i = j = 0\n    out = []\n    while i < len(a) and j < len(b):\n        if a[i] <= b[j]:\n            out.append(a[i])\n            i += 1\n        else:\n            out.append(b[j])\n            j += 1\n    return out + a[i:] + b[j:]", /merg\w+ two sorted/i, ["merge_sorted_lists", "merge"]),
  E("is_balanced", "s", "def is_balanced(s):\n    pairs = {')': '(', ']': '[', '}': '{'}\n    stack = []\n    for ch in s:\n        if ch in '([{':\n            stack.append(ch)\n        elif ch in pairs:\n            if not stack or stack.pop() != pairs[ch]:\n                return False\n    return not stack", /balanced|brackets|parenthes/i, ["balanced_brackets", "valid_parentheses"]),
  E("remove_duplicates", "items", "def remove_duplicates(items):\n    seen = set()\n    out = []\n    for x in items:\n        if x not in seen:\n            seen.add(x)\n            out.append(x)\n    return out", /duplicates|unique/i, ["dedupe", "unique", "unique_items"]),
  E("celsius_to_fahrenheit", "c", "def celsius_to_fahrenheit(c):\n    return c * 9 / 5 + 32", /celsius to fahrenheit|c to f/i, ["c_to_f"]),
  E("fahrenheit_to_celsius", "f", "def fahrenheit_to_celsius(f):\n    return (f - 32) * 5 / 9", /fahrenheit to celsius|f to c/i, ["f_to_c"]),
  E("is_leap_year", "year", "def is_leap_year(year):\n    return year % 4 == 0 and (year % 100 != 0 or year % 400 == 0)", /leap year/i, ["leap_year"]),
  E("are_anagrams", "a, b", "def are_anagrams(a, b):\n    return sorted(a.lower().replace(' ', '')) == sorted(b.lower().replace(' ', ''))", /anagram/i, ["is_anagram", "anagrams"]),
  E("sum_digits", "n", "def sum_digits(n):\n    return sum(int(d) for d in str(abs(n)))", /sum of (?:the )?digits|digit sum/i, ["digit_sum"]),
  E("reverse_list", "items", "def reverse_list(items):\n    return items[::-1]", /revers\w+ (?:a |the )?list/i, ["list_reverse"]),
  E("is_sorted", "nums", "def is_sorted(nums):\n    return all(nums[i] <= nums[i + 1] for i in range(len(nums) - 1))", /is sorted|in sorted order|sorted in ascending/i),
  E("count_occurrences", "items, x", "def count_occurrences(items, x):\n    count = 0\n    for item in items:\n        if item == x:\n            count += 1\n    return count", /occurrences|how many times/i, ["count_item"]),
  E("to_binary", "n", "def to_binary(n):\n    return bin(n)[2:]", /binary (?:string|representation)|to binary/i, ["decimal_to_binary"]),
  E("area_of_circle", "r", "import math\n\n\ndef area_of_circle(r):\n    return math.pi * r ** 2", /area of (?:a )?circle/i, ["circle_area"]),
  E("bubble_sort", "nums", "def bubble_sort(nums):\n    nums = list(nums)\n    for i in range(len(nums)):\n        for j in range(len(nums) - i - 1):\n            if nums[j] > nums[j + 1]:\n                nums[j], nums[j + 1] = nums[j + 1], nums[j]\n    return nums", /bubble sort/i),
  E("is_power_of_two", "n", "def is_power_of_two(n):\n    return n > 0 and n & (n - 1) == 0", /power of (?:2|two)/i),
];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9_]/g, "");
const OTHER_LANG = /\b(?:javascript|typescript|java\b|c\+\+|c#|rust|go\b|golang|ruby|php|swift|kotlin|bash|sql)\b/i;

export function solveCodeRequest(text: string): string | null {
  if (!/\b(?:write|create|implement|make|give me|code)\b[^.]*\b(?:function|def)\b|\bdef\b/i.test(text) || OTHER_LANG.test(text)) return null;
  const sig = text.match(/`(\w+)\s*\(([^)]*)\)`/) ?? text.match(/`(\w+)`/);
  const userName = sig?.[1];
  const userParams = sig?.[2]?.split(",").map(s => s.trim().split(/[=:]/)[0].trim()).filter(Boolean) ?? [];
  const description = text.replace(/`[^`]*`/g, " ");

  let entry: Entry | undefined;
  if (userName) {
    const n = norm(userName);
    entry = LIBRARY.find(e => norm(e.name) === n) ?? LIBRARY.find(e => e.aliases.some(a => norm(a) === n));
    // Disambiguate word_count / count_words by description.
    if (entry && ["word_count", "count_words"].includes(entry.name)) {
      const wantsFreq = /frequenc|dict|each word/i.test(description), wantsNumber = /number of words|count the words|how many words|total words/i.test(description);
      entry = LIBRARY.find(e => e.name === (wantsFreq || (entry!.name === "word_count" && !wantsNumber) ? "word_count" : "count_words"));
    }
  }
  if (!entry) {
    // No known function name: pick the entry whose keyword matches the most specific (longest) phrase.
    const hits = LIBRARY.map(e => ({ e, len: e.kw?.exec(description)?.[0].length ?? 0 })).filter(h => h.len > 0).sort((a, b) => b.len - a.len);
    entry = hits[0]?.e;
  }
  if (!entry) return null;
  // Scalar templates must not answer a request about a list: that's a different function, so abstain.
  const SCALAR = new Set(["add", "subtract", "multiply", "divide", "is_even", "is_odd", "square", "cube", "power", "absolute_value", "factorial", "fibonacci", "is_prime", "to_binary"]);
  if (SCALAR.has(entry.name) && /\b(?:list|array|nums|numbers|items|elements|each|every|all)\b/i.test(description.replace(/\b(?:a|the) (?:number|integer)\b/gi, ""))) return null;

  let code = entry.code;
  if (userParams.length === entry.params.length) {
    entry.params.forEach((from, i) => { if (userParams[i] !== from) code = code.replace(new RegExp(`(?<![\\w'])${from}(?![\\w'])`, "g"), userParams[i]); });
  }
  if (userName && norm(userName) !== norm(entry.name)) code = code.replace(new RegExp(`\\b${entry.name}\\b`, "g"), userName);
  return `\`\`\`python\n${code}\n\`\`\``;
}

/* ---------- patterns ---------- */
export function solvePattern(text: string): string | null {
  const m = text.match(/what comes next in the pattern\?\s*([\s\S]+?)\s*\?\s*$/i);
  if (!m) return null;
  const cells = Array.from(new Intl.Segmenter("en", { granularity: "grapheme" }).segment(m[1].replace(/\s+/g, " ").trim()), s => s.segment).filter(c => c.trim());
  for (let period = 1; period <= Math.floor(cells.length / 2); period++) {
    if (cells.every((c, i) => c === cells[i % period])) return cells[cells.length % period];
  }
  return null;
}

/** "What does this Python program print?" → the code to execute (the agent runs it in the sandbox). */
export function programToRun(text: string): string | null {
  if (!/what (?:does|will) (?:this|the following)[^?]*?(?:print|output|display|return)/i.test(text)) return null;
  return text.match(/```(?:python|py)?\n([\s\S]*?)```/i)?.[1]?.trim() ?? null;
}
