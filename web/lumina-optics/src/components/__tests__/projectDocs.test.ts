import { describe, expect, it } from "vitest";
import overviewDoc from "../../../docs/01-project-overview.md?raw";
import userGuideDoc from "../../../docs/02-user-guide.md?raw";
import techArchDoc from "../../../docs/03-tech-architecture.md?raw";
import engSkillsDoc from "../../../docs/04-engineering-skills.md?raw";
import drawerSource from "../ProjectDocsDrawer.tsx?raw";
import { PROJECT_DOCS, parseMarkdownBlocks } from "../ProjectDocsDrawer";

const FORBIDDEN_EMOJI_OR_DINGBAT = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const FORBIDDEN_HTML_INJECTION =
  /<\s*(script|iframe|object|embed|style|img|svg)\b|\bon[a-z]+\s*=|javascript:/i;

describe("Lumina Raytrace PBR — 4-File Engineering Dossier & Docs Reader", () => {
  const rawDocs = [
    { name: "01-project-overview.md", content: overviewDoc },
    { name: "02-user-guide.md", content: userGuideDoc },
    { name: "03-tech-architecture.md", content: techArchDoc },
    { name: "04-engineering-skills.md", content: engSkillsDoc },
  ] as const;

  it("exposes exactly 4 standalone docs in PROJECT_DOCS matching raw markdown imports", () => {
    expect(PROJECT_DOCS).toHaveLength(4);
    expect(PROJECT_DOCS.map((d) => d.index)).toEqual([0, 1, 2, 3]);
    expect(PROJECT_DOCS[0].content).toBe(overviewDoc);
    expect(PROJECT_DOCS[1].content).toBe(userGuideDoc);
    expect(PROJECT_DOCS[2].content).toBe(techArchDoc);
    expect(PROJECT_DOCS[3].content).toBe(engSkillsDoc);
  });

  it.each(rawDocs)(
    "verifies $name is non-empty, well-structured, and free of emojis or HTML injection",
    ({ content }) => {
      expect(content.trim().length).toBeGreaterThan(1500);
      expect(content.trimStart().startsWith("# ")).toBe(true);
      expect(FORBIDDEN_EMOJI_OR_DINGBAT.test(content)).toBe(false);
      expect(FORBIDDEN_HTML_INJECTION.test(content)).toBe(false);

      const blocks = parseMarkdownBlocks(content);
      const h1s = blocks.filter((b) => b.type === "heading" && b.level === 1);
      const h2s = blocks.filter((b) => b.type === "heading" && b.level === 2);
      const tables = blocks.filter((b) => b.type === "table");
      expect(h1s.length).toBe(1);
      expect(h2s.length).toBeGreaterThanOrEqual(4);
      expect(tables.length).toBeGreaterThanOrEqual(1);
    },
  );

  it("grounds all 4 standalone docs in real lumina-raytrace-pbr architecture & Living Optics facts", () => {
    expect(overviewDoc).toContain("Cook-Torrance GGX");
    expect(overviewDoc).toContain("SAH-BVH");
    expect(overviewDoc).toContain("Motorized Rotary Goniometer");
    expect(overviewDoc).toContain("Spectral Photometer Detector Carriage");
    expect(overviewDoc).toContain("golden_vectors.json");

    expect(userGuideDoc).toContain("Motorized Goniometer");
    expect(userGuideDoc).toContain("Spectral Photometer Carriage");
    expect(userGuideDoc).toContain("Laser Align");
    expect(userGuideDoc).toContain("Prism Split");
    expect(userGuideDoc).toContain("Caustic Focus");
    expect(userGuideDoc).toContain("Spectral Lock");
    expect(userGuideDoc).toContain("5-BAND RAINBOW");
    expect(userGuideDoc).toContain("Cook-Torrance GGX");
    expect(userGuideDoc).toContain("SAH-BVH");

    // Wave 21A non-human guarantee across all 4 docs
    for (const doc of rawDocs) {
      expect(doc.content).not.toMatch(/physicist|Nhà Vật Lý/i);
    }

    expect(techArchDoc).toContain("0 PointLights");
    expect(techArchDoc).toContain("FastAPI");
    expect(techArchDoc).toContain("OWASP");
    expect(techArchDoc).toContain("OpticalBrdfWipeGLSL");
    expect(techArchDoc).toContain("tvt:pause-bg-webgl");

    expect(engSkillsDoc).toContain("Deterministic Dual-Twin");
    expect(engSkillsDoc).toContain("Veach");
    expect(engSkillsDoc).toContain("GLSL 450");
    expect(engSkillsDoc).toContain("OpenUSD MaterialX");
  });

  it("enforces zero-XSS, zero-emoji, and tvt:pause-bg-webgl contract in ProjectDocsDrawer.tsx", () => {
    expect(drawerSource).not.toContain("dangerouslySetInnerHTML");
    expect(drawerSource).not.toContain("innerHTML");
    expect(drawerSource).not.toContain("eval(");
    expect(FORBIDDEN_EMOJI_OR_DINGBAT.test(drawerSource)).toBe(false);
    expect(drawerSource).toContain("tvt:pause-bg-webgl");
    expect(drawerSource).toContain('data-testid="project-docs-launcher"');
    expect(drawerSource).toContain('data-testid="project-docs-drawer"');
    expect(drawerSource).toContain("project-docs-tab-");
  });
});
