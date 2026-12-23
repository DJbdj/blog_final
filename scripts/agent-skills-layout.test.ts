import { lstatSync, readdirSync, readFileSync, readlinkSync } from "node:fs";
import path from "node:path";
import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { packAgentSkill } from "./vite-agent-skill-zip.ts";

/**
 * Skills live in `.agents/skills`, where most coding agents look. Claude Code
 * reads `.claude/skills`, so each of this repository's own skills has a link
 * there. The Skill that is published to users is installed by them, not
 * loaded from the repository, so it has none.
 */
const root = path.resolve(import.meta.dirname, "..");
const PUBLISHED = "flare-stack-blog";

const skills = readdirSync(path.join(root, ".agents/skills")).filter((name) =>
  lstatSync(path.join(root, ".agents/skills", name)).isDirectory(),
);
const internal = skills.filter((name) => name !== PUBLISHED);

const LOCAL_CLAUDE_ONLY_SKILLS = new Set(["cache-change"]);

describe("agent skills", () => {
  it("links every internal skill from .claude/skills, and nothing else", () => {
    const links = readdirSync(path.join(root, ".claude/skills"))
      .filter((name) => !LOCAL_CLAUDE_ONLY_SKILLS.has(name))
      .sort();
    expect(links).toEqual([...internal].sort());
    for (const name of links) {
      const link = path.join(root, ".claude/skills", name);
      const stat = lstatSync(link);
      // On Windows without core.symlinks=true, Git checks out symlinks as plain
      // text files holding the link target string.
      const target = stat.isSymbolicLink()
        ? readlinkSync(link)
        : stat.isFile()
          ? readFileSync(link, "utf8").trim()
          : null;
      expect(target, `${name} is a link`).toBe(`../../.agents/skills/${name}`);
    }
  });

  it("marks every internal skill so an installer does not offer it", () => {
    for (const name of internal) {
      const skill = readFileSync(
        path.join(root, ".agents/skills", name, "SKILL.md"),
        "utf8",
      ).replaceAll("\r\n", "\n");
      const frontmatter = skill.slice(0, skill.indexOf("\n---", 3));
      expect(frontmatter, name).toMatch(/^metadata:\n\s+internal: true$/m);
    }
  });

  it("packs the published skill alone into the zip the Worker serves", () => {
    const folders = new Set(
      Object.keys(unzipSync(packAgentSkill(root))).map(
        (name) => name.split("/")[0],
      ),
    );
    expect([...folders]).toEqual([PUBLISHED]);
  });
});
