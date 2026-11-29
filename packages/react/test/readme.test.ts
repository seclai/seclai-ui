// @vitest-environment node
// Keeps the README's styling tables in step with the stylesheet and markup.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");
const readme = readFileSync(join(root, "README.md"), "utf8");
const styles = readFileSync(join(root, "src", "styles.css"), "utf8");

/** Every source file's text: the stylesheet and the components that set the classes. */
function sources(dir: string): string {
  return readdirSync(dir, { withFileTypes: true })
    .map((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return sources(path);
      return /\.(tsx?|css)$/.test(entry.name) ? readFileSync(path, "utf8") : "";
    })
    .join("\n");
}

/** The README's text from `heading` up to the next heading of the same or a higher level. */
function section(heading: string): string {
  const start = readme.indexOf(`\n${heading}\n`);
  if (start < 0) throw new Error(`README has no "${heading}" section`);
  const level = heading.match(/^#+/)![0].length;
  const rest = readme.slice(start + heading.length + 2);
  const next = rest.search(new RegExp(`^#{1,${level}} `, "m"));
  return next < 0 ? rest : rest.slice(0, next);
}

describe("the README", () => {
  it("lists every CSS variable the stylesheet uses in the Styling table", () => {
    const variables = [...new Set(styles.match(/--seclai-[a-z-]+/g))];
    const table = section("## Styling");
    expect(variables.filter((name) => !table.includes(`| \`${name}\` |`))).toEqual([]);
  });

  it("lists only public classes that the components still use", () => {
    const listed = [...new Set(section("### Classes").match(/\.seclai-[a-z-]+/g))];
    expect(listed.length).toBeGreaterThan(0);
    const code = sources(join(root, "src"));
    expect(listed.filter((cls) => !new RegExp(`\\b${cls.slice(1)}(?![a-z-])`).test(code))).toEqual([]);
  });
});
