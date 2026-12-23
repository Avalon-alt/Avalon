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
  E("merge_sort", "nums", "def merge_sort(nums):\n    if len(nums) <= 1:\n        return list(nums)\n    mid = len(nums) // 2\n    left, right = merge_sort(nums[:mid]), merge_sort(nums[mid:])\n    out, i, j = [], 0, 0\n    while i < len(left) and j < len(right):\n        if left[i] <= right[j]:\n            out.append(left[i])\n            i += 1\n        else:\n            out.append(right[j])\n            j += 1\n    return out + left[i:] + right[j:]", /merge ?sort/i),
  E("quick_sort", "nums", "def quick_sort(nums):\n    if len(nums) <= 1:\n        return list(nums)\n    pivot = nums[len(nums) // 2]\n    less = [n for n in nums if n < pivot]\n    same = [n for n in nums if n == pivot]\n    more = [n for n in nums if n > pivot]\n    return quick_sort(less) + same + quick_sort(more)", /quick ?sort/i),
  E("insertion_sort", "nums", "def insertion_sort(nums):\n    nums = list(nums)\n    for i in range(1, len(nums)):\n        value, j = nums[i], i - 1\n        while j >= 0 and nums[j] > value:\n            nums[j + 1] = nums[j]\n            j -= 1\n        nums[j + 1] = value\n    return nums", /insertion sort/i),
  E("selection_sort", "nums", "def selection_sort(nums):\n    nums = list(nums)\n    for i in range(len(nums)):\n        low = min(range(i, len(nums)), key=nums.__getitem__)\n        nums[i], nums[low] = nums[low], nums[i]\n    return nums", /selection sort/i),
  E("linear_search", "arr, x", "def linear_search(arr, x):\n    for i, value in enumerate(arr):\n        if value == x:\n            return i\n    return -1", /linear search/i),
  E("primes_up_to", "n", "def primes_up_to(n):\n    if n < 2:\n        return []\n    sieve = [True] * (n + 1)\n    sieve[0] = sieve[1] = False\n    for i in range(2, int(n ** 0.5) + 1):\n        if sieve[i]:\n            for multiple in range(i * i, n + 1, i):\n                sieve[multiple] = False\n    return [i for i, prime in enumerate(sieve) if prime]", /(?:all (?:the )?)?prime numbers (?:up to|below|under|less than)|primes (?:up to|below|under|less than)|sieve of eratosthenes/i),
  E("sum_even", "nums", "def sum_even(nums):\n    return sum(n for n in nums if n % 2 == 0)", /sum (?:of )?(?:all )?(?:the )?even(?: numbers)?/i),
  E("reverse_words", "text", "def reverse_words(text):\n    return ' '.join(reversed(text.split()))", /revers\w+ (?:the )?(?:order of (?:the )?)?words/i),
  E("longest_word", "text", "def longest_word(text):\n    return max(text.split(), key=len, default='')", /longest word/i),
  E("most_common", "items", "def most_common(items):\n    counts = {}\n    for x in items:\n        counts[x] = counts.get(x, 0) + 1\n    return max(counts, key=counts.get) if counts else None", /most (?:common|frequent) (?:element|item|value|number)/i),
  E("first_unique_char", "s", "def first_unique_char(s):\n    counts = {}\n    for ch in s:\n        counts[ch] = counts.get(ch, 0) + 1\n    return next((ch for ch in s if counts[ch] == 1), None)", /first (?:unique|non[- ]repeating) char(?:acter)?/i),
  E("missing_number", "nums", "def missing_number(nums):\n    n = len(nums)\n    return n * (n + 1) // 2 - sum(nums)", /missing number/i),
  E("rotate_list", "items, k", "def rotate_list(items, k):\n    if not items:\n        return []\n    k %= len(items)\n    return items[-k:] + items[:-k] if k else list(items)", /rotat\w+ (?:a |an |the )?(?:list|array)/i),
  E("intersection", "a, b", "def intersection(a, b):\n    other = set(b)\n    return [x for x in dict.fromkeys(a) if x in other]", /intersection|common elements/i),
  E("chunk", "items, size", "def chunk(items, size):\n    return [items[i:i + size] for i in range(0, len(items), size)]", /(?:split|break|divide)\w* (?:a |an |the )?(?:list|array) into (?:chunks|groups)|\bchunk\w* (?:a |an |the )?(?:list|array)/i),
  E("caesar_cipher", "text, shift", "def caesar_cipher(text, shift):\n    out = []\n    for ch in text:\n        if 'a' <= ch <= 'z':\n            out.append(chr((ord(ch) - ord('a') + shift) % 26 + ord('a')))\n        elif 'A' <= ch <= 'Z':\n            out.append(chr((ord(ch) - ord('A') + shift) % 26 + ord('A')))\n        else:\n            out.append(ch)\n    return ''.join(out)", /caesar/i),
  E("int_to_roman", "n", "def int_to_roman(n):\n    table = [(1000, 'M'), (900, 'CM'), (500, 'D'), (400, 'CD'), (100, 'C'), (90, 'XC'), (50, 'L'), (40, 'XL'), (10, 'X'), (9, 'IX'), (5, 'V'), (4, 'IV'), (1, 'I')]\n    out = ''\n    for value, symbol in table:\n        while n >= value:\n            out += symbol\n            n -= value\n    return out", /(?:integer|number) to (?:a )?roman/i),
  E("roman_to_int", "s", "def roman_to_int(s):\n    values = {'I': 1, 'V': 5, 'X': 10, 'L': 50, 'C': 100, 'D': 500, 'M': 1000}\n    total = 0\n    for i, ch in enumerate(s):\n        smaller = i + 1 < len(s) and values[ch] < values[s[i + 1]]\n        total += -values[ch] if smaller else values[ch]\n    return total", /roman (?:numeral )?to (?:an )?(?:integer|number)/i),
];

/** JavaScript versions, keyed by the Python entry's name so both languages share the matching. */
const JAVASCRIPT: Record<string, string> = {
  add: "function add(a, b) {\n  return a + b;\n}",
  subtract: "function subtract(a, b) {\n  return a - b;\n}",
  multiply: "function multiply(a, b) {\n  return a * b;\n}",
  divide: "function divide(a, b) {\n  if (b === 0) throw new Error(\"division by zero\");\n  return a / b;\n}",
  is_even: "function isEven(n) {\n  return n % 2 === 0;\n}",
  is_odd: "function isOdd(n) {\n  return Math.abs(n % 2) === 1;\n}",
  factorial: "function factorial(n) {\n  let result = 1;\n  for (let i = 2; i <= n; i++) result *= i;\n  return result;\n}",
  fibonacci: "function fibonacci(n) {\n  let a = 0;\n  let b = 1;\n  for (let i = 0; i < n; i++) [a, b] = [b, a + b];\n  return a;\n}",
  is_prime: "function isPrime(n) {\n  if (n < 2) return false;\n  for (let i = 2; i * i <= n; i++) {\n    if (n % i === 0) return false;\n  }\n  return true;\n}",
  reverse_string: "function reverseString(s) {\n  return [...s].reverse().join(\"\");\n}",
  is_palindrome: "function isPalindrome(s) {\n  const lower = s.toLowerCase();\n  return lower === [...lower].reverse().join(\"\");\n}",
  count_vowels: "function countVowels(s) {\n  return (s.match(/[aeiou]/gi) ?? []).length;\n}",
  largest: "function largest(nums) {\n  return nums.reduce((best, n) => (n > best ? n : best));\n}",
  smallest: "function smallest(nums) {\n  return nums.reduce((best, n) => (n < best ? n : best));\n}",
  second_largest: "function secondLargest(nums) {\n  const distinct = [...new Set(nums)].sort((a, b) => a - b);\n  return distinct[distinct.length - 2];\n}",
  sum_list: "function sumList(nums) {\n  return nums.reduce((total, n) => total + n, 0);\n}",
  average: "function average(nums) {\n  return nums.reduce((total, n) => total + n, 0) / nums.length;\n}",
  flatten: "function flatten(items) {\n  return items.flat(Infinity);\n}",
  fizzbuzz: "function fizzbuzz(n) {\n  const out = [];\n  for (let i = 1; i <= n; i++) {\n    if (i % 15 === 0) out.push(\"FizzBuzz\");\n    else if (i % 3 === 0) out.push(\"Fizz\");\n    else if (i % 5 === 0) out.push(\"Buzz\");\n    else out.push(String(i));\n  }\n  return out;\n}",
  binary_search: "function binarySearch(arr, x) {\n  let lo = 0;\n  let hi = arr.length - 1;\n  while (lo <= hi) {\n    const mid = Math.floor((lo + hi) / 2);\n    if (arr[mid] === x) return mid;\n    if (arr[mid] < x) lo = mid + 1;\n    else hi = mid - 1;\n  }\n  return -1;\n}",
  two_sum: "function twoSum(nums, target) {\n  const seen = new Map();\n  for (let i = 0; i < nums.length; i++) {\n    if (seen.has(target - nums[i])) return [seen.get(target - nums[i]), i];\n    seen.set(nums[i], i);\n  }\n  return null;\n}",
  remove_duplicates: "function removeDuplicates(items) {\n  return [...new Set(items)];\n}",
  merge_sort: "function mergeSort(nums) {\n  if (nums.length <= 1) return [...nums];\n  const mid = Math.floor(nums.length / 2);\n  const left = mergeSort(nums.slice(0, mid));\n  const right = mergeSort(nums.slice(mid));\n  const out = [];\n  let i = 0;\n  let j = 0;\n  while (i < left.length && j < right.length) {\n    out.push(left[i] <= right[j] ? left[i++] : right[j++]);\n  }\n  return out.concat(left.slice(i), right.slice(j));\n}",
  quick_sort: "function quickSort(nums) {\n  if (nums.length <= 1) return [...nums];\n  const pivot = nums[Math.floor(nums.length / 2)];\n  return [\n    ...quickSort(nums.filter(n => n < pivot)),\n    ...nums.filter(n => n === pivot),\n    ...quickSort(nums.filter(n => n > pivot)),\n  ];\n}",
  bubble_sort: "function bubbleSort(input) {\n  const nums = [...input];\n  for (let i = 0; i < nums.length; i++) {\n    for (let j = 0; j < nums.length - i - 1; j++) {\n      if (nums[j] > nums[j + 1]) [nums[j], nums[j + 1]] = [nums[j + 1], nums[j]];\n    }\n  }\n  return nums;\n}",
  reverse_words: "function reverseWords(text) {\n  return text.trim().split(/\\s+/).reverse().join(\" \");\n}",
  are_anagrams: "function areAnagrams(a, b) {\n  const key = s => [...s.toLowerCase().replace(/ /g, \"\")].sort().join(\"\");\n  return key(a) === key(b);\n}",
  chunk: "function chunk(items, size) {\n  const out = [];\n  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));\n  return out;\n}",
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9_]/g, "");
const JS_REQUEST = /\b(?:javascript|js)\b/i;
const OTHER_LANG = /\b(?:typescript|java\b|c\+\+|c#|rust|go\b|golang|ruby|php|swift|kotlin|bash|sql)\b/i;

export function solveCodeRequest(text: string): string | null {
  const asksFunction = /\b(?:write|create|implement|make|give me|code)\b[^.]*\b(?:function|def)\b|\bdef\b/i.test(text);
  // "Code for ..." and "a program to ..." are looser wording, so only short requests count:
  // a long one is probably a bigger program that a single function would not answer.
  const asksProgram = /\b(?:write|create|give me|show me)\b[^.]*\b(?:code|program|script)\b/i.test(text) && text.trim().split(/\s+/).length <= 14;
  if (!(asksFunction || asksProgram) || OTHER_LANG.test(text)) return null;
  const javascript = JS_REQUEST.test(text);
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
  if (SCALAR.has(entry.name) && /\b(?:list|array|nums|numbers|items|elements|each|every|all)\b/i.test(description.replace(/\b(?:a|the|two) (?:numbers?|integers?)\b/gi, ""))) return null;

  if (javascript) {
    const source = JAVASCRIPT[entry.name];
    if (!source) return null;
    const ownName = source.match(/^function (\w+)/)![1];
    // Honour a requested function name; parameters keep their names.
    const renamed = userName ? source.replace(new RegExp(`\\b${ownName}\\b`, "g"), userName) : source;
    return `\`\`\`javascript\n${renamed}\n\`\`\``;
  }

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
