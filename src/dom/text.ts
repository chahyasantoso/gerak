/** Unit for `splitText`: `"letters"` (graphemes) or `"words"`. */
export type SplitTextBy = "letters" | "words";

/** Options for `splitText`. */
export interface SplitTextOptions {
  /** Split unit; default `"letters"`. */
  readonly by?: SplitTextBy;
}

interface Split {
  readonly text: string;
  readonly children: readonly Node[];
}

const splits = new WeakMap<HTMLElement, Split>();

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
    clipPath: "inset(50%)",
    whiteSpace: "nowrap",
    border: "0",
  });
  return span;
}

function hiddenSpan(doc: Document): HTMLSpanElement {
  const span = doc.createElement("span");
  span.setAttribute("aria-hidden", "true");
  return span;
}

function spaceSpan(doc: Document): HTMLSpanElement {
  const span = hiddenSpan(doc);
  span.style.whiteSpace = "pre-wrap";
  span.textContent = " ";
  return span;
}

/** The text the last split read while the node still holds exactly its children, else the node's text. */
function textOf(node: HTMLElement): string {
  const last = splits.get(node);
  const children = [...node.childNodes];
  if (
    last !== undefined &&
    children.length === last.children.length &&
    children.every((child, i) => child === last.children[i])
  )
    return last.text;
  return node.textContent ?? "";
}

/** Splits an element's text into word or grapheme spans while keeping one visually hidden copy for AT. */
export function splitText(node: HTMLElement, options?: SplitTextOptions): HTMLElement[] {
  const raw = textOf(node);
  const text = raw.replace(/\s+/g, " ").trim();
  const doc = node.ownerDocument;
  const children: Node[] = [];
  const result: HTMLElement[] = [];
  if (text !== "") {
    children.push(visuallyHiddenSpan(doc, text));
    const words = text.split(" ");
    const by: SplitTextBy = options?.by ?? "letters";
    const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    words.forEach((word, i) => {
      if (i > 0) children.push(spaceSpan(doc));
      const wordSpan = hiddenSpan(doc);
      wordSpan.style.display = "inline-block";
      switch (by) {
        case "words":
          wordSpan.textContent = word;
          result.push(wordSpan);
          break;
        case "letters":
          wordSpan.style.whiteSpace = "nowrap";
          for (const { segment } of segmenter.segment(word)) {
            const letterSpan = doc.createElement("span");
            letterSpan.style.display = "inline-block";
            letterSpan.textContent = segment;
            wordSpan.append(letterSpan);
            result.push(letterSpan);
          }
          break;
      }
      children.push(wordSpan);
    });
  }
  node.replaceChildren(...children);
  splits.set(node, { text: raw, children });
  return result;
}
