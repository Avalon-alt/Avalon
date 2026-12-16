import { describe, expect, it } from "vitest";
import { AVA_MODEL_ID, chat } from "./llm.js";
import { answerWithSkills, programToRun } from "./skills/index.js";
import { Frac } from "./skills/frac.js";

const ask = (text: string) => answerWithSkills(text)?.answer ?? null;
const reply = async (text: string) =>
  (await chat({ model: AVA_MODEL_ID, messages: [{ role: "system", content: "You are Ava." }, { role: "user", content: text }], maxTokens: 400 })).content;

describe("exact rational arithmetic", () => {
  it("rounds ties away from zero and never loses precision", () => {
    expect(Frac.parse("0.125").toFixed(2)).toBe("0.13");
    expect(Frac.parse("-0.125").toFixed(2)).toBe("-0.13");
    expect(new Frac(1, 3).add(new Frac(1, 6)).toString()).toBe("1/2");
    expect(Frac.parse("1.05").pow(3).toFixed(6)).toBe("1.157625");
  });
});

describe("math skill", () => {
  it.each([
    ["Find the median of: 8, 2, 77, 61, 43, 19, 9.", "19"],
    ["Find the median of: 1, 2, 3, 4.", "2.5"],
    ["Find the mean (1 decimal place) of: 79, 51, 53, 57, 7, 17, 4.", "38.3"],
    ["What's the average of 4, 8, 15, 16, 23 and 42?", "18"],
    ["What is the mode of 2, 3, 3, 5, 3, 7?", "3"],
    ["A price changes from $477 to $318. What is the percentage change (1 decimal place)?", "-33.3%"],
    ["You invest $12,000 at 2% interest compounded annually. What is it worth after 6 years? (nearest cent)", "$13,513.95"],
    ["Find the determinant of the matrix [[3, 9], [1, -3]].", "-18"],
    ["Find the determinant of the matrix [[1, 2, 3], [0, 1, 4], [5, 6, 0]].", "1"],
    ["Solve for x: -3x - 2 = -8", "x = 2"],
    ["Solve for x: 3x - 7 = 2x + 5", "x = 12"],
    ["Find the roots of x^2 + 9x + 20 = 0.", "x = -5 or x = -4"],
    ["Find the roots of x^2 + 4x + 4 = 0", "x = -2"],
    ["Evaluate the definite integral of 5x^2 from 0 to 4.", "320/3"],
    ["Differentiate f(x) = 9x^3.", "f'(x) = 27x^2"],
    ["What is the derivative of 4x^3 + 2x?", "f'(x) = 12x^2 + 2"],
    ["What is 6/8 + 1/8? Simplify your answer.", "7/8"],
    ["What is 1/2 + 1/3?", "5/6"],
    ["A bag holds 10 red and 9 blue marbles. What is the probability of drawing a red marble? Give a simplified fraction.", "10/19"],
    ["What number comes next? 1, 4, 9, 16, ?", "25"],
    ["What number comes next? 2, 4, 8, 16, ?", "32"],
    ["What is the lcm of 12 and 18?", "36"],
    ["What is 5 factorial?", "120"],
    ["convert 255 to binary", "11111111"],
    ["Simplify 12/18", "2/3"],
  ])("%s", (question, expected) => {
    expect(ask(question)).toBe(expected);
  });

  it("evaluates expressions exactly, with word operators and functions", () => {
    expect(ask("What is 7 times 8?")).toBe("7 × 8 = 56.");
    expect(ask("What is 0.1 + 0.2?")).toBe("0.1 + 0.2 = 0.3.");
    expect(ask("What is 10 mod 3?")).toBe("10 % 3 = 1.");
    expect(ask("What is the square root of 144?")).toContain("= 12");
    expect(ask("What is 9 squared?")).toContain("= 81");
  });

  it("states that division by zero is undefined instead of guessing", async () => {
    expect(ask("What is 5 divided by 0?")).toBe("Division by zero is undefined.");
  });

  it("converts units and temperatures", () => {
    expect(ask("How many feet are in 2 miles?")).toContain("10560");
    expect(ask("convert 100 fahrenheit to celsius")).toContain("37.78");
  });

  it("reports quadratics with no real roots", () => {
    expect(ask("Find the roots of x^2 + x + 1 = 0")).toMatch(/no real roots/i);
  });
});

describe("comprehension skill", () => {
  const passage = "> Larkspur was founded in 1798. For most of its history the main industry was tourism, but today about 91% of residents work in manufacturing. The population is currently 72,839.";
  it("answers structured passage questions", () => {
    expect(ask(`Read the passage:\n\n${passage}\n\nWhat was the main industry of Larkspur historically?`)).toBe("tourism");
    expect(ask(`Read the passage:\n\n${passage}\n\nDoes a majority of residents work in manufacturing? Answer Yes or No.`)).toBe("Yes");
    expect(ask(`Read the passage:\n\n${passage}\n\nDoes a majority of residents work in tourism? Answer Yes or No.`)).toBe("No");
    expect(ask(`Read the passage:\n\n${passage}\n\nIf the population of Larkspur doubled, what would it be?`)).toBe("145,678");
    expect(ask(`Read the passage:\n\n${passage}\n\nHow many years passed between the founding of Larkspur and the year 1900?`)).toBe("102");
  });
  it("tracks quantities through a story", () => {
    expect(ask("Read: Noah had 10 shells. Chen already had 6. Noah gave 1 to Chen. Then Chen found 2 more.\nHow many shells does Noah have now?")).toBe("9");
    expect(ask("Read: Noah had 10 shells. Chen already had 6. Noah gave 1 to Chen. Then Chen found 2 more.\nHow many shells does Chen have now?")).toBe("9");
    expect(ask("Read: Mia had 12 cookies. Mia ate 3. Then Mia bought 5 more.\nHow many cookies does Mia have now?")).toBe("14");
    expect(ask("Read: Ana has 7 green shells.\nWhat color are the shells?")).toBe("green");
  });
  it("refuses a story it cannot parse rather than guessing", () => {
    expect(ask("Read: Ana juggled seven flaming torches.\nHow many torches does Ana have?")).toBeNull();
  });
});

describe("English skill", () => {
  it.each([
    ["Write the plural of 'quiz'.", "quizzes"],
    ["What is the plural of church?", "churches"],
    ["Write the plural of 'city'.", "cities"],
    ["Write the past tense of 'stop'.", "stopped"],
    ["Past tense of 'drive'?", "drove"],
    ["What is the past participle of 'eat'?", "eaten"],
    ["What is the opposite of 'generous'?", "stingy"],
    ["Give a synonym for 'tiny'.", "minuscule"],
    ["Define the word 'ubiquitous'.", "present or found everywhere"],
    ["Which letter does the word 'table' start with?", "T"],
    ["How many letters are in the word 'banana'?", "6"],
  ])("%s", (question, expected) => {
    expect(ask(question)).toBe(expected);
  });

  it.each([
    ["She don't like the weather.", "She doesn't like the weather."],
    ["Their going to be late.", "They're going to be late."],
    ["Their is a problem with the car.", "There is a problem with the car."],
    ["Me and him goes to the store.", "He and I go to the store."],
    ["Between you and I, it was a mistake.", "Between you and me, it was a mistake."],
    ["Less people attended than expected.", "Fewer people attended than expected."],
    ["Neither of the answers are correct.", "Neither of the answers is correct."],
  ])("corrects %s", (bad, good) => {
    expect(ask(`Correct the grammar: "${bad}"`)).toBe(good);
  });

  it("chooses homophones from context and abstains when there is no cue", () => {
    expect(ask("Choose the correct word: ___ going to the park tomorrow.\nOptions: There, Their, They're")).toBe("They're");
    expect(ask("Choose the correct word: The dog wagged ___ tail.\nOptions: it's, its, its'")).toBe("its");
    expect(ask("Choose the correct word: He is older ___ his sister.\nOptions: then, than")).toBe("than");
    expect(ask("Choose the correct word: The weather is ___ today.\nOptions: weather, whether")).toBe("weather");
    expect(ask("Choose the correct word: Zorp ___ blarf.\nOptions: lose, loose")).toBeNull();
  });

  it("does not invent definitions for words it does not know", () => {
    expect(ask("Define the word 'zxqvbn'.")).toBeNull();
  });
});

describe("coding skill", () => {
  it("writes library functions with the caller's own names", () => {
    const code = ask("Write a Python function `is_even(number)` that returns True if the number is even.");
    expect(code).toContain("def is_even(number):");
    expect(code).toContain("return number % 2 == 0");
    expect(ask("Write a Python function `rev(s)` that reverses a string.")).toContain("def rev(s):");
  });
  it("picks a function from the description when no name is given", () => {
    expect(ask("Write a Python function to check if a number is a power of two.")).toContain("def is_power_of_two(n):");
  });
  it("never answers a list request with a scalar template", () => {
    expect(ask("Write a Python function `sum_of_squares(nums)` returning the sum of the squares of a list.")).toContain("sum(n * n for n in nums)");
    expect(ask("Write a Python function `mystery(nums)` that squares every number in a list.")).toBeNull();
  });
  it("declines other languages instead of mislabelling Python", () => {
    expect(ask("Write a JavaScript function `is_even(n)` that returns true if n is even.")).toBeNull();
  });
  it("solves visual patterns", () => {
    expect(ask("What comes next in the pattern?\n🟢 🟢 ⭐ 🟢 🟢 ⭐ 🟢 🟢 ⭐ ?")).toBe("🟢");
  });
  it("extracts a program to run rather than guessing its output", () => {
    expect(programToRun("What does this Python program print?\n\n```python\nprint(2 + 2)\n```")).toBe("print(2 + 2)");
    expect(programToRun("Write a Python function `add(a, b)`.")).toBeNull();
  });
});

describe("Ava never bluffs", () => {
  it("does not answer a different question with a stored near-match", async () => {
    // Retrieval used to answer "past tense of 'drive'" with the stored answer for 'begin'.
    expect(await reply("What is the past tense of the verb 'zorble'?")).not.toBe("began");
  });
  it.each([
    "What is the capital of France?",
    "Who wrote Hamlet?",
    "Write me a poem about autumn.",
    "Tell me a joke.",
  ])("abstains on %s", async question => {
    expect(await reply(question)).toMatch(/don’t have enough matching training data/);
  });
});
