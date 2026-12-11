// The Markdown of the content a blog article or a docs page uses: lists, code, quotes, rules, line breaks, tables,
// emphasis and links, with Markdown characters in the text escaped.
import { htmlToMarkdown } from "@softure-ai/seo/server";
import { describe, expect, it } from "vitest";

function convert(html: string): string | null {
  return htmlToMarkdown(html, { root: null, frontmatter: false });
}

describe("htmlToMarkdown blocks", () => {
  it("writes bullet and numbered lists, nested ones indented under their item", () => {
    expect(convert("<ul><li>One</li><li>Two<ul><li>Nested</li></ul></li></ul><ol start=3><li>Three</li><li><p>Four</p><p>More</p></li></ol>")).toBe(
      "- One\n- Two\n  - Nested\n\n3. Three\n4. Four\n   More\n",
    );
  });

  it("fences a code block with its language and wraps inline code, emphasis and strikethrough", () => {
    expect(convert('<pre><code class="language-ts">const a = 1;\nconst b = `x`;\n</code></pre><p>Use <code>npm ci</code>, <em>then</em> <del>not</del> <b>this</b>.</p>')).toBe(
      "```ts\nconst a = 1;\nconst b = `x`;\n```\n\nUse `npm ci`, _then_ ~~not~~ **this**.\n",
    );
  });

  it("quotes a blockquote line by line and keeps rules and line breaks", () => {
    expect(convert("<blockquote><p>Quote</p><p>Second</p></blockquote><hr><p>Line one<br>Line two</p>")).toBe(
      "> Quote\n>\n> Second\n\n---\n\nLine one  \nLine two\n",
    );
  });

  it("escapes Markdown characters in the text", () => {
    expect(convert("<p>2 * 3, a_b, [x], &lt;tag&gt;</p><p>- not a list</p><p>1. not a list</p>")).toBe(
      "2 \\* 3, a\\_b, \\[x\\], \\<tag\\>\n\n\\- not a list\n\n1\\. not a list\n",
    );
  });

  it("pads a table's columns and escapes a pipe in a cell", () => {
    expect(convert("<table><thead><tr><th>Name</th><th>Price</th></tr></thead><tbody><tr><td>Pro | Team</td><td>10</td></tr><tr><td>A</td></tr></tbody></table>")).toBe(
      "| Name        | Price |\n| ----------- | ----- |\n| Pro \\| Team | 10    |\n| A           |       |\n",
    );
  });

  it("links an image, names an empty link by its label and encodes a destination's spaces and parentheses", () => {
    expect(convert('<p><a href="/a b(c)"><img src="/i.png" alt="Logo"></a> <a href="/x" aria-label="Close"></a> <a>no href</a></p><div>Loose <span>inline</span> text<div>inner block</div>tail</div>')).toBe(
      "[![Logo](/i.png)](/a%20b%28c%29) [Close](/x) no href\n\nLoose inline text\n\ninner block\n\ntail\n",
    );
  });
});
