import { describe, expect, it } from "vitest";
import { chat } from "./llm.js";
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
    ["compound interest on $1000 at 5% for 3 years", "Interest: $157.63. Total: $1157.63 (compounded once a year)."],
    ["simple interest on $500 at 4% for 2 years", "Interest: $40.00. Total: $540.00."],
    ["what is the interest on $500 at 4% for 2 years", "Simple interest - Interest: $40.00. Total: $540.00. Compounded once a year - Interest: $40.80. Total: $540.80."],
    ["20% off $45", "$36.00 (you save $9.00)."],
    ["what are the factors of 36", "The factors of 36 are 1, 2, 3, 4, 6, 9, 12, 18, 36."],
    ["round 1.005 to 2 decimal places", "1.01"],
    ["100 f to c", "100°F = 37.78°C."],
    ["what is 3/4 as a percent", "3/4 = 75%"],
    ["0.375 as a fraction", "0.375 = 3/8"],
    ["area of a rectangle 5 by 8", "The area is 40 square units."],
    ["volume of a cube with side 3", "The volume is 27 cubic units."],
    ["area of a triangle with base 10 and height 4", "The area is 20 square units."],
    ["half of 90", "45"],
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
    "150% off 20",
    "2/0 as a percent",
    "perimeter of a cube with side 3",
    "double 37 and add 1",
  ])("leaves %s alone", question => {
    expect(solveEveryday(question)).toBeNull();
  });
});

describe("stored examples", () => {
  it("are not reused when the numbers differ", async () => {
    const reply = await chat({ messages: [{ role: "user", content: "You invest $500 at 4% interest compounded annually. What is it worth after 2 years? (nearest cent)" }] });
    expect(reply.content).not.toContain("9,773.60");
  });
});

describe("time and jokes", () => {
  const say = async (content: string, timeZone?: string) => (await chat({ messages: [{ role: "user", content }], timeZone })).content;

  it("gives the time in the user's zone", async () => {
    expect(await say("what time is it", "America/Phoenix")).toContain("MST");
    expect(await say("what's the time?")).toContain("UTC");
  });

  it("does not guess the time somewhere else", async () => {
    expect(await say("what time is it in Tokyo")).not.toContain("It's ");
  });

  it("tells a different joke the second time", async () => {
    const first = await chat({ messages: [{ role: "user", content: "tell me a joke" }] });
    const second = await chat({ messages: [{ role: "user", content: "tell me a joke" }, { role: "assistant", content: first.content }, { role: "user", content: "another joke" }] });
    expect(second.content).not.toContain(first.content);
  });
});
