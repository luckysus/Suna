import type {Root, PhrasingContent} from "mdast";

/** Expand wiki references only in prose; code and existing links remain literal. */
export default function remarkWikiLinks() {
  return (tree: Root) => {
    const walk = (node: {type: string; children?: unknown[]}) => {
      if (!node.children || ["link", "linkReference", "code", "inlineCode"].includes(node.type)) return;
      node.children = node.children.flatMap(value => {
        const child = value as {type: string; value?: string; children?: unknown[]};
        if (child.type !== "text") {walk(child); return [child];}
        const text = child.value || "", parts: PhrasingContent[] = [];
        let offset = 0;
        for (const match of text.matchAll(/\[\[([^\[\]\n]+)\]\]/g)) {
          const [slug, ...labels] = match[1].split("|");
          if (!slug.trim()) continue;
          if (match.index! > offset) parts.push({type: "text", value: text.slice(offset, match.index)});
          parts.push({type: "link", url: "#wiki=" + encodeURIComponent(slug.trim()), children: [{type: "text", value: labels.join("|").trim() || slug.trim()}]});
          offset = match.index! + match[0].length;
        }
        if (!parts.length) return [child];
        if (offset < text.length) parts.push({type: "text", value: text.slice(offset)});
        return parts;
      });
    };
    walk(tree);
  };
}
