import { describe, expect, it } from "vitest";
import { answerMultipleSkillParts } from "./brain05.js";
import { AVA_MODEL_ID, AVA_MODEL_NAME, AVA_RETRIEVAL_MODEL_ID } from "./llm.js";

describe("Ava 0.05 deterministic brain integration", () => {
  it("uses the product version while preserving the retrieval artifact identity", () => {
    expect(AVA_MODEL_ID).toBe("ava-0.05-beta");
    expect(AVA_MODEL_NAME).toContain("Ava 0.05 beta");
    expect(AVA_RETRIEVAL_MODEL_ID).toBe("ava-0.4-beta");
  });

  it("solves multiple supported requests separately with deterministic skills", () => {
    expect(answerMultipleSkillParts("What is 2+2? What is 3+3?"))
      .toBe("• 2 + 2 = 4.\n• 3 + 3 = 6.");
  });

  it("abstains on unsupported parts instead of returning a partial answer", () => {
    expect(answerMultipleSkillParts("What is 2+2? Explain quantum gravity"))
      .toBeNull();
  });

  it("does not split code, learning, memory, or file-building commands", () => {
    expect(answerMultipleSkillParts("Run this: ```python\nprint(2)\n```\nNow what is 2+2?"))
      .toBeNull();
    expect(answerMultipleSkillParts("learn that a dog is a mammal; what is 2+2?"))
      .toBeNull();
    expect(answerMultipleSkillParts("build a calculator; what is 2+2?"))
      .toBeNull();
  });
});
