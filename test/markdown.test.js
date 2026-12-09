import test from "node:test";
import assert from "node:assert/strict";
import { parseHTML } from "linkedom";
import { domToMarkdown } from "../src/markdown.js";

function root(html) {
  return parseHTML(`<div data-response-body>${html}</div>`).document.querySelector("[data-response-body]");
}

test("rebuilds streamed Markdown and preserves exact copy-code payloads", () => {
  const answer = root(`
    <p data-d-component="text"><span>Sorting is useful.</span></p>
    <p data-d-component="text"><span>Try </span><code data-d-component="code">sort()</code><span data-d-whitespace="preserve">\n</span><span>Next line.</span></p>
    <ul data-d-component="list" data-d-marker="bullet">
      <li data-d-component="list-item"><strong>Merge</strong> sort</li>
      <li data-d-component="list-item">Quick sort</li>
    </ul>
    <ol data-d-component="list" data-d-marker="decimal">
      <li data-d-component="list-item">First</li>
      <li data-d-component="list-item">Second</li>
    </ol>
    <div data-client-defined-widget="code_block">
      <div data-markdown-copy="exclude"><span class="truncate">Python</span><button>Copy</button></div>
      <div data-chatgpt-copy-code="">not the original Python</div>
    </div>
    <div data-client-defined-widget="code_block">
      <div data-markdown-copy="exclude"><span class="truncate">Diff</span></div>
      <div data-chatgpt-copy-code="">not the original diff</div>
    </div>
    <button>Retry</button><svg><text>Icon</text></svg><span hidden>hidden</span>
    <div data-markdown-copy="exclude">metadata</div>`);
  const python = "def greet():\n    print('hi')";
  const diff = "--- a/a.py\n+++ b/a.py\n@@ -1 +1 @@\n-old\n+new  \n\n\n";
  const copies = answer.querySelectorAll("[data-chatgpt-copy-code]");
  copies[0].setAttribute("data-chatgpt-copy-code", python);
  copies[1].setAttribute("data-chatgpt-copy-code", diff);
  const expected = [
    "Sorting is useful.",
    "Try `sort()`  \nNext line.",
    "- **Merge** sort\n- Quick sort",
    "1. First\n2. Second",
    "```python\ndef greet():\n    print('hi')\n```",
    "```diff\n--- a/a.py\n+++ b/a.py\n@@ -1 +1 @@\n-old\n+new  \n\n\n\n```",
  ].join("\n\n");
  assert.equal(domToMarkdown(answer), expected);
  // Evaluate a fresh function without module bindings, as Playwright does.
  assert.equal(new Function(`return (${domToMarkdown.toString()})`)()(answer), expected);
});

test("nested lists, generic blocks and longer fences", () => {
  const answer = root(`<h2>Title</h2><blockquote><p><em>Quote</em><br>line</p></blockquote><hr>
    <ol start="9"><li>Outer<ul><li>Inner</li></ul></li><li>Next</li></ol>
    <p><a href="https://example.com">Link</a></p>
    <table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>x|y</td><td>z</td></tr></tbody></table>
    <div data-client-defined-widget="code_block"><div data-chatgpt-copy-code=""></div></div>`);
  answer.querySelector("[data-chatgpt-copy-code]").setAttribute("data-chatgpt-copy-code", "```\n  x\n```");
  assert.equal(domToMarkdown(answer), [
    "## Title",
    "> *Quote*  \n> line",
    "---",
    "9. Outer\n   - Inner\n10. Next",
    "[Link](https://example.com)",
    "| A | B |\n| --- | --- |\n| x\\|y | z |",
    "````\n```\n  x\n```\n````",
  ].join("\n\n"));
});
