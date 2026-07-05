import { describe, expect, it } from "vitest";

import { getConfiguredStartLevel, transformHeadingNumbers } from "../src/headingNumbering";

describe("getConfiguredStartLevel", () => {
  it("prefers nested frontmatter configuration", () => {
    expect(
      getConfiguredStartLevel(
        { defaultStartLevel: 1 },
        {
          headingNumbering: {
            startLevel: 3,
          },
        },
      ),
    ).toBe(3);
  });

  it("supports the existing cssclasses convention", () => {
    expect(getConfiguredStartLevel({ defaultStartLevel: 1 }, { cssclasses: "numbered-headings-from-h2" })).toBe(2);
  });
});

describe("transformHeadingNumbers", () => {
  it("writes numbers while ignoring frontmatter and fenced code blocks", () => {
    const source = [
      "---",
      "title: Example",
      "---",
      "# Title",
      "## Intro",
      "### Scope",
      "```ts",
      "## Not a heading",
      "```",
      "## Next",
      "",
    ].join("\n");

    const result = transformHeadingNumbers(source, 2, {}, "write");

    expect(result.content).toBe(
      [
        "---",
        "title: Example",
        "---",
        "# Title",
        "## 1. Intro",
        "### 1.1 Scope",
        "```ts",
        "## Not a heading",
        "```",
        "## 2. Next",
        "",
      ].join("\n"),
    );
    expect(result.numberedHeadings).toBe(3);
  });

  it("supports heading and section skip markers", () => {
    const source = [
      "## Appendix <!-- no-number-only -->",
      "### Child",
      "## Draft <!-- no-number-section -->",
      "### Hidden child",
      "## After",
    ].join("\n");

    const result = transformHeadingNumbers(source, 2, {}, "write");

    expect(result.content).toBe(
      [
        "## Appendix <!-- no-number-only -->",
        "### 1.1 Child",
        "## Draft <!-- no-number-section -->",
        "### Hidden child",
        "## 2. After",
      ].join("\n"),
    );
  });

  it("clears existing numbers", () => {
    const result = transformHeadingNumbers(["## 1. Intro", "### 1.1 Scope", "## Plain"].join("\n"), 2, {}, "clear");

    expect(result.content).toBe(["## Intro", "### Scope", "## Plain"].join("\n"));
    expect(result.changedLines).toBe(2);
  });
});
