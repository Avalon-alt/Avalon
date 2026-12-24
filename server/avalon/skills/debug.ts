/**
 * Rule-based bug finder for short Python and JavaScript snippets and common error messages.
 * It checks for a fixed list of well-known mistakes and says so; it does not run or
 * understand the program, so a clean result never means the code is correct.
 */

type Rule = { test: RegExp; say: string };

const PYTHON_RULES: Rule[] = [
  { test: /^\s*(?:def|class)\b.*[^:\s]\s*$|^\s*(?:if|elif|while)\b[^:]*[^:\s\\([{,]\s*$|^\s*for\b.*\bin\b[^:]*[^:\s\\([{,]\s*$|^\s*(?:else|try|finally)\s*$/, say: "This line needs a colon at the end." },
  { test: /^\s*(?:if|elif|while)\s+[^=<>!:(]*[\w\])]\s*=(?!=)/, say: "`=` assigns a value. Use `==` to compare." },
  { test: /^\s*def\b.*=\s*(?:\[\s*\]|\{\s*\}|list\(\)|dict\(\)|set\(\))/, say: "A list, dict or set as a default value is shared between calls. Default to `None` and create it inside the function." },
  { test: /[!=]=\s*None\b/, say: "Compare with `None` using `is None` or `is not None`." },
  { test: /\bis\s+(?:not\s+)?(?:""|''|\d)/, say: "`is` checks identity, not value. Use `==` or `!=` here." },
  { test: /^\s*except\s*:/, say: "A bare `except:` also hides Ctrl+C and typos. Catch a specific error, such as `except ValueError:`." },
  { test: /^\s*print\s+(?![(=])\S/, say: "In Python 3, `print` needs parentheses: `print(...)`." },
  { test: /range\(\s*len\([^()]*\)\s*\+\s*1\s*\)/, say: "`range(len(x) + 1)` goes one past the last index. Use `range(len(x))`." },
];

const JAVASCRIPT_RULES: Rule[] = [
  { test: /\b(?:if|while)\s*\(\s*[\w.$[\]]+\s*=(?![=>])/, say: "`=` assigns a value. Use `===` to compare." },
  { test: /(?<![=!<>])[!=]=(?!=)(?!\s*null\b)/, say: "`==` and `!=` convert types before comparing. Use `===` or `!==`." },
  { test: /<=\s*[\w.$]+\.length\b/, say: "`<= length` goes one past the last index. Use `<`." },
  { test: /\.forEach\(\s*async\b/, say: "`forEach` does not wait for async callbacks. Use `for...of` with `await`, or `Promise.all` with `map`." },
  { test: /\bfor\s*\(\s*var\b/, say: "`var` in a loop is shared by every callback created inside it. Use `let`." },
  { test: /=\s*fetch\(/, say: "`fetch` returns a promise. Put `await` before it inside an `async` function." },
  { test: /\.sort\(\s*\)/, say: "`.sort()` compares items as text, so 10 sorts before 2. For numbers use `.sort((a, b) => a - b)`." },
];

const ERRORS: [RegExp, string][] = [
  [/IndentationError|unexpected indent/i, "Python's indentation is inconsistent. Indent each block by the same amount (4 spaces) and don't mix tabs with spaces."],
  [/can only concatenate str/i, "You are joining text and a number. Convert the number with `str(n)`, or use an f-string: f\"total: {n}\"."],
  [/NameError.*not defined/i, "Python doesn't know that name. Check the spelling and capital letters, and make sure it is assigned or imported before this line."],
  [/IndexError|list index out of range/i, "You asked for a position that doesn't exist. Valid indexes run from 0 to len(list) - 1; check for an empty list and off-by-one loop limits."],
  [/KeyError/i, "The dictionary has no such key. Use `d.get(key)`, or check `if key in d` first."],
  [/ZeroDivisionError/i, "Something is divided by zero. Check the divisor before dividing."],
  [/ModuleNotFoundError|No module named/i, "That package isn't installed for the Python you are running, or the name is misspelled. Try `python -m pip install <name>`."],
  [/'NoneType' object/i, "A value is `None` where you expected an object. A function that forgets to `return`, or a method such as `list.sort()` that returns nothing, is a common cause."],
  [/invalid literal for int/i, "`int()` was given text that isn't a whole number. Strip spaces and validate the input, or catch `ValueError`."],
  [/Cannot read propert(?:y|ies) of (?:undefined|null)/i, "You read a property from `undefined` or `null`. Check where that value comes from, whether data has loaded yet, and consider `?.`."],
  [/is not a function/i, "The value you are calling isn't a function. Check the spelling, what you imported, and whether a variable is shadowing the function name."],
  [/ReferenceError|is not defined/i, "That name doesn't exist at this point. Check the spelling, the scope, and that it is declared or imported first."],
  [/Unexpected token|SyntaxError/i, "The code can't be parsed. Look on the reported line and the one above it for a missing bracket, quote, comma or colon."],
];

/** Blank out string contents and comments so rules don't fire on text inside them. */
function codeOnly(line: string, python: boolean) {
  const noStrings = line.replace(/"(?:\\.|[^"\\])*"/g, '""').replace(/'(?:\\.|[^'\\])*'/g, "''").replace(/`(?:\\.|[^`\\])*`/g, "``");
  return noStrings.replace(python ? /#.*$/ : /\/\/.*$|\/\*.*?\*\//g, "");
}

function bracketProblem(code: string): string | null {
  const open: string[] = [];
  const pairs: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
  for (const ch of code) {
    if ("([{".includes(ch)) open.push(ch);
    else if (ch in pairs && open.pop() !== pairs[ch]) return `There is a \`${ch}\` with no matching \`${pairs[ch]}\`.`;
  }
  return open.length ? `A \`${open[open.length - 1]}\` is never closed.` : null;
}

export function solveDebug(text: string): string | null {
  const fenced = text.match(/```([\w+-]*)[^\S\n]*\n([\s\S]*?)```/);
  // Also accept code pasted without fences under a first line such as "fix this bug:".
  const [first, ...rest] = text.split("\n");
  const pasted = !fenced && /\b(?:bug|debug|fix|wrong)\b/i.test(first) && /[=(){}]|^\s*(?:def|for|if|while) /m.test(rest.join("\n"));
  const block = fenced ?? (pasted ? ["", "", rest.join("\n")] : null);
  const asks = /\b(?:bug|bugs|debug|fix|wrong|error|not working|doesn'?t work|broken|review)\b/i.test(text.replace(/```[\s\S]*?```/g, " "));
  if (!block) {
    if (/^\s*(?:can you |please )?(?:find (?:the |my |a )?bugs?|debug|fix)(?: in)?(?: (?:this|my))?(?: code)?[?.!: ]*$/i.test(text)) {
      return "Paste your Python or JavaScript code and the error message, and I'll check it for common mistakes.";
    }
    // An error message on its own, or a question about one.
    if (!asks && !/\b\w*Error\b/.test(text)) return null;
    if (!/\b\w*Error\b|cannot read propert|is not a function|is not defined|out of range|no module named|unexpected (?:token|indent)/i.test(text)) return null;
    return ERRORS.find(([pattern]) => pattern.test(text))?.[1] ?? null;
  }
  if (!asks) return null;

  const [, tag, source] = block;
  const python = /^py/i.test(tag) || (!tag && /^\s*(?:def |class |import |from \w+ import|elif |print\b)/m.test(source));
  const javascript = /^(?:js|jsx|javascript|ts|tsx|typescript)$/i.test(tag) || (!tag && !python && /\b(?:function|const|let|var)\b|=>/.test(source));
  if (!python && !javascript) return "My bug finder only checks Python and JavaScript. Put the code in a ```python or ```js block if it is one of those.";

  const lines = source.split("\n").map(line => codeOnly(line, python));
  const findings: string[] = [];
  let depth = 0;
  lines.forEach((line, index) => {
    const inside = depth > 0;
    depth += (line.match(/[([{]/g)?.length ?? 0) - (line.match(/[)\]}]/g)?.length ?? 0);
    // A header can span several lines inside brackets, so don't ask for a colon there.
    if (python && (inside || depth > 0)) return;
    for (const rule of python ? PYTHON_RULES : JAVASCRIPT_RULES) {
      if (rule.test.test(line)) findings.push(`- Line ${index + 1}: ${rule.say}`);
    }
  });
  const brackets = /"""|'''/.test(source) ? null : bracketProblem(lines.join("\n"));
  if (brackets) findings.push(`- ${brackets}`);
  const errorHelp = ERRORS.find(([pattern]) => pattern.test(text.replace(/```[\s\S]*?```/g, " ")))?.[1];

  const report = findings.length
    ? `Possible problems:\n${findings.join("\n")}`
    : "I didn't spot any of the common mistakes I check for. That doesn't mean the code is correct: I don't run it or follow its logic.";
  return errorHelp ? `${report}\n\nAbout the error: ${errorHelp}` : report;
}
