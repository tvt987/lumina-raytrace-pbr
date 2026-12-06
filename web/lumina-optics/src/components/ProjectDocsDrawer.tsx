import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import overviewDoc from "../../docs/01-project-overview.md?raw";
import userGuideDoc from "../../docs/02-user-guide.md?raw";
import techArchDoc from "../../docs/03-tech-architecture.md?raw";
import engSkillsDoc from "../../docs/04-engineering-skills.md?raw";
import type { Locale } from "../i18n/translations";

export interface ProjectDocEntry {
  readonly id: string;
  readonly index: number;
  readonly filename: string;
  readonly tabVi: string;
  readonly tabEn: string;
  readonly accent: "gold" | "cyan" | "violet" | "emerald";
  readonly content: string;
}

export const PROJECT_DOCS: readonly ProjectDocEntry[] = [
  {
    id: "overview",
    index: 0,
    filename: "docs/01-project-overview.md",
    tabVi: "01 Tổng Quan",
    tabEn: "01 Overview",
    accent: "gold",
    content: overviewDoc,
  },
  {
    id: "guide",
    index: 1,
    filename: "docs/02-user-guide.md",
    tabVi: "02 Hướng Dẫn",
    tabEn: "02 User Guide",
    accent: "cyan",
    content: userGuideDoc,
  },
  {
    id: "architecture",
    index: 2,
    filename: "docs/03-tech-architecture.md",
    tabVi: "03 Công Nghệ",
    tabEn: "03 Tech Stack",
    accent: "violet",
    content: techArchDoc,
  },
  {
    id: "skills",
    index: 3,
    filename: "docs/04-engineering-skills.md",
    tabVi: "04 Kỹ Năng",
    tabEn: "04 Eng Skills",
    accent: "emerald",
    content: engSkillsDoc,
  },
] as const;

export type MarkdownBlock =
  | { readonly type: "heading"; readonly level: 1 | 2 | 3 | 4; readonly text: string; readonly id: string }
  | { readonly type: "paragraph"; readonly text: string }
  | { readonly type: "blockquote"; readonly text: string }
  | { readonly type: "hr" }
  | { readonly type: "code"; readonly lang: string; readonly code: string }
  | { readonly type: "list"; readonly ordered: boolean; readonly items: readonly string[] }
  | { readonly type: "table"; readonly headers: readonly string[]; readonly rows: readonly (readonly string[])[] };

function slugifyHeading(text: string, fallbackIndex: number): string {
  const cleaned = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned.length > 0 ? `doc-sec-${cleaned}` : `doc-sec-${fallbackIndex}`;
}

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|")) trimmed = trimmed.slice(0, -1);
  return trimmed.split("|").map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|") || !trimmed.includes("-")) return false;
  const cells = splitTableRow(trimmed);
  if (cells.length === 0) return false;
  return cells.every((c) => /^:?-{3,}:?$/.test(c));
}

export function parseMarkdownBlocks(raw: string): MarkdownBlock[] {
  const normalized = raw.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  const blocks: MarkdownBlock[] = [];
  const usedIds = new Map<string, number>();

  const uniqueSlug = (text: string, idx: number): string => {
    const base = slugifyHeading(text, idx);
    const seen = usedIds.get(base) ?? 0;
    usedIds.set(base, seen + 1);
    return seen === 0 ? base : `${base}-${seen}`;
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed.length === 0) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim() || "text";
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: "code", lang, code: codeLines.join("\n") });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: "hr" });
      i += 1;
      continue;
    }

    // Headings H1..H4
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4;
      const text = headingMatch[2].trim();
      blocks.push({ type: "heading", level, text, id: uniqueSlug(text, i) });
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push({ type: "blockquote", text: quoteLines.join(" ") });
      continue;
    }

    // Markdown table
    if (trimmed.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(trimmed);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length) {
        const rowTrimmed = lines[i].trim();
        if (rowTrimmed.length === 0 || !rowTrimmed.includes("|")) break;
        rows.push(splitTableRow(rowTrimmed));
        i += 1;
      }
      blocks.push({ type: "table", headers, rows });
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const itemLine = lines[i].trim();
        if (/^[-*]\s+/.test(itemLine)) {
          items.push(itemLine.replace(/^[-*]\s+/, ""));
          i += 1;
        } else if (
          items.length > 0 &&
          itemLine.length > 0 &&
          /^\s{2,}[-*]\s+/.test(lines[i])
        ) {
          items.push(itemLine.replace(/^[-*]\s+/, ""));
          i += 1;
        } else {
          break;
        }
      }
      blocks.push({ type: "list", ordered: false, items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const itemLine = lines[i].trim();
        if (/^\d+\.\s+/.test(itemLine)) {
          items.push(itemLine.replace(/^\d+\.\s+/, ""));
          i += 1;
        } else if (
          items.length > 0 &&
          itemLine.length > 0 &&
          /^\s{2,}[-*]\s+/.test(lines[i])
        ) {
          items[items.length - 1] = `${items[items.length - 1]} — ${itemLine.replace(/^[-*]\s+/, "")}`;
          i += 1;
        } else {
          break;
        }
      }
      blocks.push({ type: "list", ordered: true, items });
      continue;
    }

    // Paragraph
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i].trim();
      if (
        cur.length === 0 ||
        cur.startsWith("```") ||
        cur.startsWith(">") ||
        /^(#{1,4})\s+/.test(cur) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(cur) ||
        /^[-*]\s+/.test(cur) ||
        /^\d+\.\s+/.test(cur) ||
        (cur.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(cur);
      i += 1;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: "paragraph", text: paraLines.join(" ") });
    } else {
      i += 1;
    }
  }

  return blocks;
}

function isSafeHttpUrl(url: string): boolean {
  const lower = url.trim().toLowerCase();
  return lower.startsWith("https://") || lower.startsWith("http://");
}

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  let tokenIdx = 0;

  const pushPlain = (segment: string) => {
    if (segment.length > 0) {
      nodes.push(segment);
    }
  };

  while (cursor < text.length) {
    // 1. Inline code `...`
    if (text[cursor] === "`") {
      const end = text.indexOf("`", cursor + 1);
      if (end > cursor + 1) {
        nodes.push(
          <code key={`${keyPrefix}-c-${tokenIdx++}`} className="docs-inline-code">
            {text.slice(cursor + 1, end)}
          </code>,
        );
        cursor = end + 1;
        continue;
      }
    }

    // 2. Bold **...**
    if (text.startsWith("**", cursor)) {
      const end = text.indexOf("**", cursor + 2);
      if (end > cursor + 2) {
        const inner = text.slice(cursor + 2, end);
        nodes.push(
          <strong key={`${keyPrefix}-b-${tokenIdx++}`} className="docs-strong">
            {renderInline(inner, `${keyPrefix}-bi-${tokenIdx}`)}
          </strong>,
        );
        cursor = end + 2;
        continue;
      }
    }

    // 3. Safe HTTP/HTTPS link [label](url)
    if (text[cursor] === "[") {
      const closeBracket = text.indexOf("]", cursor + 1);
      if (closeBracket > cursor + 1 && text[closeBracket + 1] === "(") {
        const closeParen = text.indexOf(")", closeBracket + 2);
        if (closeParen > closeBracket + 2) {
          const label = text.slice(cursor + 1, closeBracket);
          const href = text.slice(closeBracket + 2, closeParen).trim();
          if (isSafeHttpUrl(href)) {
            nodes.push(
              <a
                key={`${keyPrefix}-a-${tokenIdx++}`}
                className="docs-link"
                href={href}
                target="_blank"
                rel="noopener noreferrer"
              >
                {label}
              </a>,
            );
            cursor = closeParen + 1;
            continue;
          }
        }
      }
    }

    // 4. Italic *...* (single asterisk not followed by space or another asterisk)
    if (text[cursor] === "*" && text[cursor + 1] !== "*" && text[cursor + 1] !== " ") {
      const end = text.indexOf("*", cursor + 1);
      if (end > cursor + 1 && text[end - 1] !== " ") {
        nodes.push(
          <em key={`${keyPrefix}-i-${tokenIdx++}`} className="docs-em">
            {text.slice(cursor + 1, end)}
          </em>,
        );
        cursor = end + 1;
        continue;
      }
    }

    // Consume plain text until next potential delimiter
    let nextPos = text.length;
    for (const ch of ["`", "*", "["]) {
      const found = text.indexOf(ch, cursor + 1);
      if (found !== -1 && found < nextPos) {
        nextPos = found;
      }
    }
    pushPlain(text.slice(cursor, nextPos));
    cursor = nextPos;
  }

  return nodes;
}

const DocsBookIcon: React.FC<{ readonly size?: number }> = ({ size = 14 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
    <line x1="9" y1="7" x2="16" y2="7" />
    <line x1="9" y1="11" x2="15" y2="11" />
  </svg>
);

export interface ProjectDocsDrawerProps {
  readonly locale?: Locale;
  readonly initialOpen?: boolean;
}

export const ProjectDocsDrawer: React.FC<ProjectDocsDrawerProps> = ({
  locale = "en",
  initialOpen = false,
}) => {
  const [isOpen, setIsOpen] = useState<boolean>(initialOpen);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [copied, setCopied] = useState<boolean>(false);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const activeDoc = PROJECT_DOCS[activeIndex] ?? PROJECT_DOCS[0];
  const parsedBlocks = useMemo(() => parseMarkdownBlocks(activeDoc.content), [activeDoc.content]);

  const sectionLinks = useMemo(
    () =>
      parsedBlocks.filter(
        (b): b is Extract<MarkdownBlock, { type: "heading" }> =>
          b.type === "heading" && b.level === 2,
      ),
    [parsedBlocks],
  );

  // Pause background WebGL2 runtime when Docs Reader is open (0% GPU while reading!)
  useEffect(() => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(
      new CustomEvent("tvt:pause-bg-webgl", { detail: { paused: isOpen } }),
    );
    return () => {
      if (isOpen) {
        window.dispatchEvent(
          new CustomEvent("tvt:pause-bg-webgl", { detail: { paused: false } }),
        );
      }
    };
  }, [isOpen]);

  // Lock background page scroll while modal is open + handle Escape key cleanly
  useEffect(() => {
    if (!isOpen || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.stopPropagation();
        setIsOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [isOpen]);

  // Reset scroll to top on tab switch
  useEffect(() => {
    if (isOpen && scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop = 0;
    }
    setCopied(false);
  }, [activeIndex, isOpen]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyMarkdown = useCallback(() => {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(activeDoc.content).catch(() => {
        // Clipboard permission unavailable in headless context
      });
    }
    setCopied(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      copyTimerRef.current = null;
    }, 1800);
  }, [activeDoc.content]);

  const handleJumpSection = useCallback((sectionId: string) => {
    const container = scrollBodyRef.current;
    if (!container) return;
    const target = container.querySelector<HTMLElement>(`#${CSS.escape(sectionId)}`);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  const isVi = locale === "vi";

  const drawerModal =
    isOpen && typeof document !== "undefined"
      ? createPortal(
          <div
            className="docs-modal-backdrop"
            role="presentation"
            onClick={(ev) => {
              if (ev.target === ev.currentTarget) {
                setIsOpen(false);
              }
            }}
          >
            <section
              className="docs-drawer-panel"
              role="dialog"
              aria-modal="true"
              aria-labelledby="project-docs-title"
              data-testid="project-docs-drawer"
            >
              <header className="docs-drawer-header">
                <div className="docs-header-left">
                  <span className="docs-header-icon">
                    <DocsBookIcon size={16} />
                  </span>
                  <div className="docs-header-titles">
                    <h2 id="project-docs-title" className="docs-modal-title">
                      {isVi
                        ? "Hồ Sơ Kỹ Thuật — Lumina Raytrace PBR"
                        : "Engineering Dossier — Lumina Raytrace PBR"}
                    </h2>
                    <span className="docs-modal-meta">
                      {`${activeDoc.filename} · ${isVi ? "WebGL tạm dừng (0 GPU)" : "WebGL paused (0 GPU)"}`}
                    </span>
                  </div>
                </div>

                <div className="docs-header-actions">
                  <button
                    type="button"
                    className={`docs-action-btn ${copied ? "docs-action-copied" : ""}`}
                    onClick={handleCopyMarkdown}
                  >
                    {copied
                      ? isVi
                        ? "Đã Chép MD"
                        : "Copied MD"
                      : isVi
                        ? "Chép Markdown"
                        : "Copy Markdown"}
                  </button>
                  <button
                    type="button"
                    className="docs-close-btn"
                    onClick={() => setIsOpen(false)}
                    aria-label={isVi ? "Đóng tài liệu" : "Close documentation"}
                  >
                    ESC
                  </button>
                </div>
              </header>

              <nav
                className="docs-tabs-bar"
                role="tablist"
                aria-label={isVi ? "Danh mục tài liệu" : "Documentation sections"}
              >
                {PROJECT_DOCS.map((doc) => {
                  const selected = doc.index === activeIndex;
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      data-testid={`project-docs-tab-${doc.index}`}
                      className={`docs-tab-btn ${selected ? `docs-tab-active docs-accent-${doc.accent}` : ""}`}
                      onClick={() => setActiveIndex(doc.index)}
                    >
                      {isVi ? doc.tabVi : doc.tabEn}
                    </button>
                  );
                })}
              </nav>

              {sectionLinks.length > 0 && (
                <div className="docs-jump-bar" aria-label={isVi ? "Chuyển mục nhanh" : "Quick jump"}>
                  <span className="docs-jump-label">{isVi ? "Mục:" : "Jump:"}</span>
                  <div className="docs-jump-pills">
                    {sectionLinks.map((sec) => (
                      <button
                        key={sec.id}
                        type="button"
                        className="docs-jump-pill"
                        onClick={() => handleJumpSection(sec.id)}
                      >
                        {sec.text}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div ref={scrollBodyRef} className="docs-scroll-body scroll-contain">
                <article className="docs-markdown-article">
                  {parsedBlocks.map((block, bIdx) => {
                    const bKey = `${activeDoc.id}-${bIdx}`;
                    if (block.type === "heading") {
                      if (block.level === 1) {
                        return (
                          <h1 key={bKey} id={block.id} className="docs-h1">
                            {renderInline(block.text, bKey)}
                          </h1>
                        );
                      }
                      if (block.level === 2) {
                        return (
                          <h2 key={bKey} id={block.id} className="docs-h2">
                            {renderInline(block.text, bKey)}
                          </h2>
                        );
                      }
                      if (block.level === 3) {
                        return (
                          <h3 key={bKey} id={block.id} className="docs-h3">
                            {renderInline(block.text, bKey)}
                          </h3>
                        );
                      }
                      return (
                        <h4 key={bKey} id={block.id} className="docs-h4">
                          {renderInline(block.text, bKey)}
                        </h4>
                      );
                    }

                    if (block.type === "hr") {
                      return <hr key={bKey} className="docs-hr" />;
                    }

                    if (block.type === "blockquote") {
                      return (
                        <blockquote key={bKey} className="docs-quote">
                          {renderInline(block.text, bKey)}
                        </blockquote>
                      );
                    }

                    if (block.type === "code") {
                      return (
                        <div key={bKey} className="docs-code-block">
                          <div className="docs-code-head">
                            <span>{block.lang.toUpperCase()}</span>
                          </div>
                          <pre className="docs-code-pre">
                            <code>{block.code}</code>
                          </pre>
                        </div>
                      );
                    }

                    if (block.type === "list") {
                      const ListTag = block.ordered ? "ol" : "ul";
                      return (
                        <ListTag
                          key={bKey}
                          className={block.ordered ? "docs-ol" : "docs-ul"}
                        >
                          {block.items.map((item, itemIdx) => (
                            <li key={`${bKey}-li-${itemIdx}`}>
                              {renderInline(item, `${bKey}-li-${itemIdx}`)}
                            </li>
                          ))}
                        </ListTag>
                      );
                    }

                    if (block.type === "table") {
                      return (
                        <div key={bKey} className="docs-table-wrap">
                          <table className="docs-table">
                            <thead>
                              <tr>
                                {block.headers.map((head, hIdx) => (
                                  <th key={`${bKey}-th-${hIdx}`}>
                                    {renderInline(head, `${bKey}-th-${hIdx}`)}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {block.rows.map((row, rIdx) => (
                                <tr key={`${bKey}-tr-${rIdx}`}>
                                  {row.map((cell, cIdx) => (
                                    <td key={`${bKey}-td-${rIdx}-${cIdx}`}>
                                      {renderInline(cell, `${bKey}-td-${rIdx}-${cIdx}`)}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      );
                    }

                    return (
                      <p key={bKey} className="docs-p">
                        {renderInline(block.text, bKey)}
                      </p>
                    );
                  })}
                </article>
              </div>
            </section>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        type="button"
        className={`docs-launcher-btn ${isOpen ? "docs-launcher-active" : ""}`}
        data-testid="project-docs-launcher"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label={isVi ? "Mở tài liệu dự án" : "Open project documentation"}
        onClick={() => setIsOpen(true)}
      >
        <DocsBookIcon size={14} />
        <span>{isVi ? "Tài Liệu" : "Docs"}</span>
      </button>
      {drawerModal}
    </>
  );
};

export default ProjectDocsDrawer;
