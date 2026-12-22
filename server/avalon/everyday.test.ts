import { describe, expect, it } from "vitest";
import { answerWithSkills } from "./skills/index.js";
import { solveEveryday } from "./skills/everyday.js";

const ask = (text: string) => answerWithSkills(text)?.answer ?? null;

describe("everyday skills", () => {
  it.each([
    ["15% tip on $48.50", "Tip: $7.28. Total: $55.78."],
    ["What is the area of a circle with radius 5?", "The area is about 78.54 square units."],
    ["A train travels 120 miles in 2 hours. What is its speed?", "60 miles per hour."],
    ["If I have 3 apples and buy 5 more, how many do I have?", "You have 8 apples."],
    ["I have 10 cookies and eat 4, how many do I have left?", "You have 6 cookies."],
    ["how many r's in strawberry", '"strawberry" contains 3 "r".'],
    ["Sort these: pear, apple, mango", "apple, mango, pear"],
    ["Sort these numbers: 10, 2, 33", "2, 10, 33"],
    ["how many ounces in a pound", "There are 16 ounces in a pound."],
  ])("%s", (question, expected) => {
    expect(ask(question)).toBe(expected);
  });

  it.each(["name all of pie", "what is pi", "digits of pi", "what are all the digits of pi"])("gives digits for %s", question => {
    expect(ask(question)).toContain("3.14159265358979323846");
  });

  it("explains a known concept", () => {
    expect(ask("Explain gravity simply")).toContain("attraction between things that have mass");
  });

  it.each([
    "What is the capital of France?",
    "Explain gravity on Mars compared with Earth",
    "What is constructor?",
    "what is pie",
    "If I have 3 apples and buy 5 oranges, how many apples do I have?",
    "I have 2 apples and eat 5, how many do I have left?",
    "Sort these: New York, Boston",
    "how many ounces in a gallon of gold",
  ])("leaves %s alone", question => {
    expect(solveEveryday(question)).toBeNull();
  });
});
