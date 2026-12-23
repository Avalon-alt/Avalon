import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { solveCodeRequest } from "./skills/coding.js";

const code = (question: string) => solveCodeRequest(question)?.match(/```(?:python|javascript)\n([\s\S]*?)\n```/)?.[1] ?? null;

// [request wording, Python call, JavaScript call, expected value as JSON]
const CASES: [string, string, string | null, string][] = [
  ["merge sort", "merge_sort([5,2,9,1,5])", "mergeSort([5,2,9,1,5])", "[1,2,5,5,9]"],
  ["quick sort", "quick_sort([5,2,9,1,5])", "quickSort([5,2,9,1,5])", "[1,2,5,5,9]"],
  ["bubble sort", "bubble_sort([3,1,2])", "bubbleSort([3,1,2])", "[1,2,3]"],
  ["insertion sort", "insertion_sort([3,1,2,1])", null, "[1,1,2,3]"],
  ["selection sort", "selection_sort([3,1,2,1])", null, "[1,1,2,3]"],
  ["linear search", "linear_search([4,5,6], 6)", null, "2"],
  ["find all prime numbers up to n", "primes_up_to(30)", null, "[2,3,5,7,11,13,17,19,23,29]"],
  ["sum of the even numbers in a list", "sum_even([1,2,3,4])", null, "6"],
  ["reverse the words in a sentence", "reverse_words('a b c')", "reverseWords('a b c')", '"c b a"'],
  ["find the longest word", "longest_word('a bbb cc')", null, '"bbb"'],
  ["find the most common element", "most_common([1,2,2,3])", null, "2"],
  ["find the first unique character", "first_unique_char('aabc')", null, '"b"'],
  ["find the missing number", "missing_number([0,1,3])", null, "2"],
  ["rotate a list", "rotate_list([1,2,3,4], 1)", null, "[4,1,2,3]"],
  ["find the intersection of two lists", "intersection([1,2,2,3], [2,3,4])", null, "[2,3]"],
  ["split a list into chunks", "chunk([1,2,3,4,5], 2)", "chunk([1,2,3,4,5], 2)", "[[1,2],[3,4],[5]]"],
  ["do a caesar cipher", "caesar_cipher('Abz!', 1)", null, '"Bca!"'],
  ["convert an integer to roman numerals", "int_to_roman(1994)", null, '"MCMXCIV"'],
  ["convert a roman numeral to an integer", "roman_to_int('MCMXCIV')", null, "1994"],
  ["check if a number is prime", "is_prime(97)", "isPrime(97)", "true"],
  ["check if a number is even", "is_even(4)", "isEven(4)", "true"],
  ["check if a number is odd", "is_odd(-3)", "isOdd(-3)", "true"],
  ["add two numbers", "add(2,3)", "add(2,3)", "5"],
  ["subtract two numbers", "subtract(5,3)", "subtract(5,3)", "2"],
  ["multiply two numbers", "multiply(4,3)", "multiply(4,3)", "12"],
  ["divide two numbers", "divide(9,3)", "divide(9,3)", "3"],
  ["compute a factorial", "factorial(5)", "factorial(5)", "120"],
  ["compute fibonacci", "fibonacci(10)", "fibonacci(10)", "55"],
  ["reverse a string", "reverse_string('abc')", "reverseString('abc')", '"cba"'],
  ["check for a palindrome", "is_palindrome('Level')", "isPalindrome('Level')", "true"],
  ["count the vowels", "count_vowels('hello')", "countVowels('hello')", "2"],
  ["find the largest number", "largest([1,9,3])", "largest([1,9,3])", "9"],
  ["find the smallest number", "smallest([4,1,3])", "smallest([4,1,3])", "1"],
  ["find the second largest", "second_largest([5,5,3,1])", "secondLargest([5,5,3,1])", "3"],
  ["sum a list", "sum_list([1,2,3])", "sumList([1,2,3])", "6"],
  ["find the average", "average([2,4])", "average([2,4])", "3"],
  ["flatten a nested list", "flatten([1,[2,[3]]])", "flatten([1,[2,[3]]])", "[1,2,3]"],
  ["solve fizzbuzz", "fizzbuzz(5)", "fizzbuzz(5)", '["1","2","Fizz","4","Buzz"]'],
  ["do a binary search", "binary_search([1,3,5,7], 5)", "binarySearch([1,3,5,7], 5)", "2"],
  ["solve two sum", "two_sum([2,7,11], 9)", "twoSum([2,7,11], 9)", "[0,1]"],
  ["remove duplicates", "remove_duplicates([1,1,2])", "removeDuplicates([1,1,2])", "[1,2]"],
  ["check for anagrams", "are_anagrams('Listen','Silent')", "areAnagrams('Listen','Silent')", "true"],
];

describe("coding skill snippets run correctly", () => {
  it.each(CASES)("python: %s", (wording, call, _js, expected) => {
    const program = `${code(`Write a Python function to ${wording}`)}\nimport json\nprint(json.dumps(${call}))`;
    const run = spawnSync("python3", ["-c", program], { encoding: "utf8" });
    expect(run.stderr).toBe("");
    expect(JSON.stringify(JSON.parse(run.stdout))).toBe(expected);
  });

  it.each(CASES.filter(c => c[2]))("javascript: %s", (wording, _py, call, expected) => {
    const source = code(`Write a JavaScript function to ${wording}`);
    expect(JSON.stringify(new Function(`${source}\nreturn ${call};`)())).toBe(expected);
  });
});

describe("coding skill limits", () => {
  it("accepts looser wording and a requested name", () => {
    expect(code("give me code for merge sort")).toContain("def merge_sort");
    expect(code("write a JavaScript function `flip` that reverses a string")).toContain("function flip(");
  });

  it.each([
    "write a function to add a list of numbers",
    "write a TypeScript function to reverse a string",
    "write a JavaScript function to do a caesar cipher",
    "write a program for my school that tracks every student and removes duplicates from the weekly report",
  ])("declines: %s", question => {
    expect(solveCodeRequest(question)).toBeNull();
  });
});
