/** Unit for `splitText`: `"letters"` (graphemes) or `"words"`. */
export type SplitTextBy = "letters" | "words";

/** Options for `splitText`. */
export interface SplitTextOptions {
  /** Split unit; default `"letters"`. */
  readonly by?: SplitTextBy;
}

const originals = new WeakMap<HTMLElement, string>();

function visuallyHiddenSpan(doc: Document, text: string): HTMLSpanElement {
  const span = doc.createElement("span");
  span.textContent = text;
  Object.assign(span.style, {
    position: "absolute",
    width: "1px",
    height: "1px",
    padding: "0",
    margin: "-1px",
    overflow: "hidden",
    clip: "rect(0, 0, 0, 0)",
    whiteSpace: "nowrap",
    border: "0",
  });
  return span;
}

/** Splits an element's text into word or grapheme spans while keeping one visually hidden copy for AT. */
export function splitText(node: HTMLElement, options?: SplitTextOptions): HTMLElement[] {
  const raw = originals.get(node) ?? node.textContent ?? "";
  originals.set(node, raw);
  const text = raw.replace(/\s+/g, " ").trim();
  if (text === "") {
    node.replaceChildren();
    return [];
  }

  const doc = node.ownerDocument;
  const by: SplitTextBy = options?.by ?? "letters";
  const words = text.split(" ");
  const children: Node[] = [visuallyHiddenSpan(doc, text)];
  const result: HTMLElement[] = [];

  switch (by) {
    case "words": {
      for (let i = 0; i < words.length; i++) {
        if (i > 0) children.push(doc.createTextNode(" "));
        const span = doc.createElement("span");
        span.setAttribute("aria-hidden", "true");
        span.style.display = "inline-block";
        span.textContent = words[i] ?? "";
        children.push(span);
        result.push(span);
      }
      break;
    }
    case "letters": {
      const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
      for (let i = 0; i < words.length; i++) {
        if (i > 0) children.push(doc.createTextNode(" "));
        const wordSpan = doc.createElement("span");
        wordSpan.setAttribute("aria-hidden", "true");
        wordSpan.style.display = "inline-block";
        wordSpan.style.whiteSpace = "nowrap";
        for (const { segment } of segmenter.segment(words[i] ?? "")) {
          const letterSpan = doc.createElement("span");
          letterSpan.style.display = "inline-block";
          letterSpan.textContent = segment;
          wordSpan.append(letterSpan);
          result.push(letterSpan);
        }
        children.push(wordSpan);
      }
      break;
    }
  }

  node.replaceChildren(...children);
  return result;
}
