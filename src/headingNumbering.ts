export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;
export type TransformMode = "write" | "clear";
export type Frontmatter = Record<string, unknown>;

export interface HeadingNumberWriterSettings {
  defaultStartLevel: HeadingLevel;
}

export interface TransformResult {
  content: string;
  changedLines: number;
  numberedHeadings: number;
  unnumberedHeadings: number;
}

interface HeadingLine {
  level: HeadingLevel;
  hashes: string;
  spacing: string;
  text: string;
  closing: string;
}

interface SkipRules {
  skipOnly: string[];
  skipSection: string[];
}

export const DEFAULT_SETTINGS: HeadingNumberWriterSettings = {
  defaultStartLevel: 2,
};

const HEADING_RE = /^(#{1,6})([ \t]+)(.*?)([ \t]+#{1,}\s*)?$/;
const FENCE_RE = /^\s*(`{3,}|~{3,})/;
const NO_NUMBER_ONLY_RE = /<!--\s*no-number-only\s*-->/i;
const NO_NUMBER_SECTION_RE = /<!--\s*(?:no-number|no-number-section)\s*-->/i;
const NO_NUMBER_ONLY_ATTR_RE = /\{\.no-number-only\}/i;
const NO_NUMBER_SECTION_ATTR_RE = /\{\.no-number(?:-section)?\}/i;

function asArray(value: unknown): unknown[] {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  if (typeof value === "string") return value.split(/[\s,]+/).filter(Boolean);
  return [];
}

function toHeadingLevel(value: unknown): HeadingLevel | null {
  const numericValue = Number(value);
  if (Number.isInteger(numericValue) && numericValue >= 1 && numericValue <= 6) {
    return numericValue as HeadingLevel;
  }

  return null;
}

function getCssClasses(frontmatter: Frontmatter): string[] {
  return asArray(frontmatter.cssclasses ?? frontmatter.cssclass).map(String);
}

function getNestedConfig(frontmatter: Frontmatter): Frontmatter {
  const value = frontmatter.headingNumbering ?? frontmatter.heading_numbering;
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Frontmatter) : {};
}

export function getConfiguredStartLevel(
  settings: HeadingNumberWriterSettings,
  frontmatter: Frontmatter,
): HeadingLevel {
  const config = getNestedConfig(frontmatter);
  const configured = toHeadingLevel(
    config.startLevel ??
      config.start_level ??
      frontmatter.headingNumberStart ??
      frontmatter.heading_number_start,
  );

  if (configured) {
    return configured;
  }

  const cssclasses = getCssClasses(frontmatter);
  if (cssclasses.includes("numbered-headings-from-h2")) return 2;
  if (cssclasses.includes("numbered-headings")) return 1;

  return toHeadingLevel(settings.defaultStartLevel) ?? DEFAULT_SETTINGS.defaultStartLevel;
}

function stripControlMarkers(value: unknown): string {
  return String(value || "")
    .replace(/<!--\s*no-number(?:-section|-only)?\s*-->/gi, "")
    .replace(/\{\.no-number(?:-section|-only)?\}/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalize(value: unknown): string {
  return stripControlMarkers(value).replace(/\s+/g, " ").trim();
}

function markerMatch(text: string, marker: "only" | "section"): boolean {
  if (marker === "only") {
    return NO_NUMBER_ONLY_RE.test(text) || NO_NUMBER_ONLY_ATTR_RE.test(text);
  }

  return NO_NUMBER_SECTION_RE.test(text) || NO_NUMBER_SECTION_ATTR_RE.test(text);
}

function toRuleList(value: unknown): string[] {
  return asArray(value)
    .map((item) => String(item).trim())
    .filter(Boolean);
}

function ruleMatches(rule: string, text: string): boolean {
  if (!rule) return false;

  const normalized = normalize(text);
  if (rule.startsWith("/") && rule.lastIndexOf("/") > 0) {
    const lastSlash = rule.lastIndexOf("/");
    const pattern = rule.slice(1, lastSlash);
    const flags = rule.slice(lastSlash + 1);

    try {
      return new RegExp(pattern, flags).test(normalized);
    } catch {
      return false;
    }
  }

  const normalizedRule = normalize(rule);
  return normalized === normalizedRule || normalized.includes(normalizedRule);
}

function anyRuleMatches(rules: string[], text: string): boolean {
  return rules.some((rule) => ruleMatches(rule, text));
}

function getEol(content: string): string {
  return content.includes("\r\n") ? "\r\n" : "\n";
}

function parseHeadingLine(line: string): HeadingLine | null {
  const match = line.match(HEADING_RE);
  if (!match) return null;

  return {
    level: match[1].length as HeadingLevel,
    hashes: match[1],
    spacing: match[2],
    text: match[3],
    closing: match[4] || "",
  };
}

function numberPrefixPattern(level: HeadingLevel, startLevel: HeadingLevel): RegExp | null {
  const depth = level - startLevel + 1;
  if (depth < 1) return null;
  if (depth === 1) return /^\s*\d+\.\s+/;
  return new RegExp(`^\\s*\\d+(?:\\.\\d+){${depth - 1}}\\s+`);
}

function stripExistingNumber(text: string, level: HeadingLevel, startLevel: HeadingLevel): string {
  const pattern = numberPrefixPattern(level, startLevel);
  const trimmed = String(text || "").trim();
  return pattern ? trimmed.replace(pattern, "") : trimmed;
}

function formatNumber(parts: number[]): string {
  if (!parts.length) return "";
  const value = parts.join(".");
  return parts.length === 1 ? `${value}.` : value;
}

function hasMissingAncestor(counters: number[], startLevel: HeadingLevel, level: HeadingLevel): boolean {
  for (let parent = startLevel; parent < level; parent += 1) {
    if (counters[parent] === 0) return true;
  }

  return false;
}

function buildRules(frontmatter: Frontmatter): SkipRules {
  const config = getNestedConfig(frontmatter);

  return {
    skipOnly: toRuleList(config.skipOnly ?? config.skip_only ?? frontmatter.headingNumberSkipOnly),
    skipSection: toRuleList(config.skipSection ?? config.skip_section ?? frontmatter.headingNumberSkipSection),
  };
}

export function transformHeadingNumbers(
  content: string,
  startLevel: HeadingLevel,
  frontmatter: Frontmatter,
  mode: TransformMode,
): TransformResult {
  const eol = getEol(content);
  const lines = content.split(/\r?\n/);
  const counters = Array(7).fill(0) as number[];
  const rules = buildRules(frontmatter);
  let fence: string | null = null;
  let frontmatterOpen = lines[0]?.trim() === "---";
  let skippedSectionLevel: HeadingLevel | null = null;
  let changedLines = 0;
  let numberedHeadings = 0;
  let unnumberedHeadings = 0;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];

    if (frontmatterOpen) {
      if (index > 0 && /^(---|\.\.\.)\s*$/.test(line)) {
        frontmatterOpen = false;
      }
      continue;
    }

    const fenceMatch = line.match(FENCE_RE);
    if (fence) {
      if (fenceMatch && fenceMatch[1][0] === fence[0] && fenceMatch[1].length >= fence.length) {
        fence = null;
      }
      continue;
    }

    if (fenceMatch) {
      fence = fenceMatch[1];
      continue;
    }

    const heading = parseHeadingLine(line);
    if (!heading) continue;

    if (skippedSectionLevel !== null && heading.level <= skippedSectionLevel) {
      skippedSectionLevel = null;
    }

    for (let level = heading.level + 1; level <= 6; level += 1) {
      counters[level] = 0;
    }

    const cleanText = stripExistingNumber(heading.text, heading.level, startLevel);
    const skipOnly = markerMatch(cleanText, "only") || anyRuleMatches(rules.skipOnly, cleanText);
    const skipSection = markerMatch(cleanText, "section") || anyRuleMatches(rules.skipSection, cleanText);
    const insideSkippedSection = skippedSectionLevel !== null && heading.level > skippedSectionLevel;
    const outsideRange = heading.level < startLevel;
    const canNumber =
      !outsideRange &&
      !insideSkippedSection &&
      !skipSection &&
      !hasMissingAncestor(counters, startLevel, heading.level);

    let nextText = cleanText;

    if (mode === "write" && canNumber) {
      counters[heading.level] += 1;

      if (skipOnly) {
        unnumberedHeadings += 1;
      } else {
        const number = formatNumber(counters.slice(startLevel, heading.level + 1));
        nextText = `${number} ${cleanText}`;
        numberedHeadings += 1;
      }
    } else {
      unnumberedHeadings += 1;
    }

    if (mode === "write" && skipSection) {
      skippedSectionLevel = heading.level;
    }

    const nextLine = `${heading.hashes}${heading.spacing}${nextText}${heading.closing}`;
    if (nextLine !== line) {
      lines[index] = nextLine;
      changedLines += 1;
    }
  }

  return {
    content: lines.join(eol),
    changedLines,
    numberedHeadings,
    unnumberedHeadings,
  };
}
