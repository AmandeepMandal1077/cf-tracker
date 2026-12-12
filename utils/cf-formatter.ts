import katex from "katex";

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const escapeWithBreaks = (value: string) =>
  escapeHtml(value).replace(/\n/g, "<br/>");

/**
 * Luogu uses $...$ / $$...$$ while Codeforces uses $$$...$$$.
 * Normalise everything to the $$$ form the formatter understands.
 */
export function normalizeMath(text: string) {
  if (!text.includes("$") || text.includes("$$$")) return text;

  let out = "";
  let i = 0;
  while (i < text.length) {
    if (text[i] !== "$") {
      out += text[i];
      i += 1;
      continue;
    }

    const delim = text[i + 1] === "$" ? "$$" : "$";
    const end = text.indexOf(delim, i + delim.length);
    if (end === -1) {
      out += text.slice(i);
      break;
    }

    const content = text.slice(i + delim.length, end);
    out += "$$$" + content + "$$$";
    i = end + delim.length;
  }
  return out;
}

export function codeforcesDescriptionFormat(rawString: string) {
  let cursor = 0;
  let body = "";
  const MATH_DELIM = "$$$";

  while (cursor < rawString.length) {
    const start = rawString.indexOf(MATH_DELIM, cursor);

    if (start === -1) {
      body += escapeWithBreaks(rawString.slice(cursor));
      break;
    }

    if (start > cursor) {
      body += escapeWithBreaks(rawString.slice(cursor, start));
    }

    const end = rawString.indexOf(MATH_DELIM, start + MATH_DELIM.length);

    if (end === -1) {
      body += escapeWithBreaks(rawString.slice(start));
      break;
    }

    const mathContent = rawString.slice(start + MATH_DELIM.length, end);
    if (mathContent.trim()) {
      body += katex.renderToString(mathContent, { throwOnError: false });
    }

    cursor = end + MATH_DELIM.length;
  }

  return body.length ? `<span>${body}</span>` : "";
}

export function codeforcesInputFormat(rawString: string) {
  let cursor = 0;
  let body = "";

  const INPUT_DELIM = "input";
  const OUTPUT_DELIM = "output";
  while (cursor < rawString.length) {
    const start = rawString.indexOf(INPUT_DELIM, cursor);
    if (start === -1) {
      body += escapeWithBreaks(rawString.slice(cursor));
      break;
    }

    if (start > cursor) {
      body += escapeWithBreaks(rawString.slice(cursor, start));
    }

    body += `<br/><strong>${INPUT_DELIM}</strong>`;

    const end = rawString.indexOf(OUTPUT_DELIM, start + INPUT_DELIM.length);

    if (end === -1) {
      body += escapeWithBreaks(rawString.slice(start));
      break;
    }

    const inputContent = rawString.slice(start + INPUT_DELIM.length, end);
    body += escapeWithBreaks(inputContent);

    cursor = end + OUTPUT_DELIM.length;
    body += `<br/><strong>${OUTPUT_DELIM}</strong>`;
  }

  return body.length ? `<span>${body}</span>` : "";
}
