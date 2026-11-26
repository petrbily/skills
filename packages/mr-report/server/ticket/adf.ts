/**
 * Atlassian Document Format (Jira's rich-text JSON) → plain markdown, good
 * enough for reading a ticket and finding its acceptance-criteria section.
 * Not a faithful converter: marks other than links are dropped.
 */
type AdfNode = {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: unknown[];
  marks?: unknown[];
};

const asNode = (value: unknown): AdfNode =>
  value !== null && typeof value === "object" ? value : {};

const children = (node: AdfNode): AdfNode[] => (node.content ?? []).map(asNode);

const attr = (node: AdfNode, key: string): string | undefined => {
  const value = node.attrs?.[key];
  return typeof value === "string" ? value : undefined;
};

function inline(nodes: AdfNode[], indent: string): string {
  return nodes
    .map((node) => {
      switch (node.type) {
        case "text": {
          const text = node.text ?? "";
          const link = (node.marks ?? []).map(asNode).find((m) => m.type === "link");
          const href = link ? attr(link, "href") : undefined;
          return href && href !== text ? `${text} (${href})` : text;
        }
        case "hardBreak":
          return `\n${indent}`;
        case "mention":
          return attr(node, "text") ?? "";
        case "emoji":
          return attr(node, "text") ?? attr(node, "shortName") ?? "";
        case "inlineCard":
          return attr(node, "url") ?? "";
        default:
          return inline(children(node), indent);
      }
    })
    .join("");
}

function isAllBold(nodes: AdfNode[]): boolean {
  const texts = nodes.filter((n) => n.type === "text" && (n.text ?? "").trim() !== "");
  return (
    texts.length > 0 &&
    texts.length === nodes.filter((n) => n.type !== "hardBreak").length &&
    texts.every((n) => (n.marks ?? []).map(asNode).some((m) => m.type === "strong"))
  );
}

function listItem(node: AdfNode, indent: string, marker: string): string {
  const inner = indent + " ".repeat(marker.length);
  const [first, ...rest] = children(node);
  const head =
    first?.type === "paragraph"
      ? inline(children(first), inner)
      : first
        ? block(first, "")
        : "";
  const tail = (first?.type === "paragraph" ? rest : children(node).slice(1))
    .map((child) => block(child, inner))
    .filter(Boolean);
  return [`${indent}${marker}${head}`, ...tail].join("\n");
}

function block(node: AdfNode, indent: string): string {
  switch (node.type) {
    case "paragraph": {
      const text = inline(children(node), indent);
      // A paragraph that is bold throughout is a label ("**Out of scope:**");
      // keep it recognisable. Bold inside a sentence is dropped.
      return (
        indent + (isAllBold(children(node)) && text.trim() ? `**${text.trim()}**` : text)
      );
    }
    case "heading": {
      const level = typeof node.attrs?.level === "number" ? node.attrs.level : 1;
      return `${indent}${"#".repeat(level)} ${inline(children(node), indent)}`;
    }
    case "bulletList":
      return children(node)
        .map((item) => listItem(item, indent, "- "))
        .join("\n");
    case "orderedList":
      return children(node)
        .map((item, i) => listItem(item, indent, `${i + 1}. `))
        .join("\n");
    case "codeBlock":
      return `${indent}\`\`\`${attr(node, "language") ?? ""}\n${inline(children(node), indent)}\n${indent}\`\`\``;
    case "table":
      return children(node)
        .map(
          (row) =>
            indent +
            children(row)
              .map((cell) => blocks(children(cell), "").replace(/\n+/g, " "))
              .join(" | "),
        )
        .join("\n");
    case "blockquote":
      return blocks(children(node), "")
        .split("\n")
        .map((line) => `${indent}> ${line}`)
        .join("\n");
    case "rule":
      return `${indent}---`;
    case "text":
    case "hardBreak":
    case "mention":
    case "emoji":
    case "inlineCard":
      return indent + inline([node], indent);
    default:
      return blocks(children(node), indent);
  }
}

function blocks(nodes: AdfNode[], indent: string): string {
  return nodes
    .map((node) => block(node, indent))
    .filter((text) => text.trim() !== "")
    .join("\n\n");
}

export function adfToMarkdown(doc: unknown): string {
  if (typeof doc === "string") return doc;
  if (doc === null || doc === undefined) return "";
  return block(asNode(doc), "");
}
