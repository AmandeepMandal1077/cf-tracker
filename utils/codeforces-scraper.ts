import {
  codeforcesDescriptionFormat,
  codeforcesInputFormat,
  normalizeMath,
} from "./cf-formatter";

type ProblemDetails = {
  titleRaw: string;
  titleFormatted: string;
  timeLimit: string;
  memoryLimit: string;
  problemStatementRaw: string;
  problemStatementFormatted: string;
  inputStatementRaw: string;
  inputStatementFormatted: string;
  outputStatementRaw: string;
  outputStatementFormatted: string;
  examplesRaw: string;
  examplesFormatted: string;
  noteRaw: string;
  noteFormatted: string;
};

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

// A scrape per problem; parallel requests for the same problem share one fetch.
const inFlight = new Map<string, Promise<ProblemDetails>>();

function parseProblemId(url: string) {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("Invalid problem URL");
  }

  if (parsed.hostname !== "codeforces.com" && parsed.hostname !== "www.codeforces.com") {
    throw new Error("Only codeforces.com problem URLs are supported");
  }

  const match = parsed.pathname.match(
    /\/(?:problemset\/problem|contest)\/(\d+)\/(?:problem\/)?([A-Za-z0-9]+)/,
  );
  if (!match) throw new Error("Invalid problem URL");

  return { contestId: match[1], index: match[2] };
}

async function fetchProblemDetails(url: string): Promise<ProblemDetails> {
  const { contestId, index } = parseProblemId(url);

  const response = await fetch(
    `https://www.luogu.com.cn/problem/CF${contestId}${index}`,
    {
      headers: { "user-agent": USER_AGENT, accept: "text/html" },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    },
  );

  if (!response.ok) {
    throw new Error(`Problem mirror returned ${response.status}`);
  }

  const html = await response.text();
  const raw = html.match(
    /<script id="lentille-context" type="application\/json">([\s\S]*?)<\/script>/,
  );
  if (!raw) throw new Error("Problem statement not available on the mirror");

  let problem;
  try {
    problem = JSON.parse(raw[1])?.data?.problem;
  } catch {
    throw new Error("Problem statement could not be read from the mirror");
  }

  const content = problem?.content;
  if (!content?.description) {
    throw new Error("Problem statement not available on the mirror");
  }

  const titleRaw: string = content.name ?? "";
  const problemStatementRaw = normalizeMath(content.description);
  const inputStatementRaw = normalizeMath(content.formatI ?? "");
  const outputStatementRaw = normalizeMath(content.formatO ?? "");
  const noteRaw = normalizeMath(content.hint ?? "");

  const timeMs = problem.limits?.time?.[0];
  const memoryKb = problem.limits?.memory?.[0];

  // shortcut: memory is displayed in whole megabytes, good enough for CF limits.
  const timeLimit = timeMs ? `${timeMs / 1000} second(s)` : "";
  const memoryLimit = memoryKb
    ? `${Math.round(memoryKb / 1000)} megabytes`
    : "";

  const examplesRaw = (problem.samples ?? [])
    .map(
      ([input, output]: [string, string]) =>
        `input\n${(input ?? "").trimEnd()}\noutput\n${(output ?? "").trimEnd()}`,
    )
    .join("\n");

  return {
    titleRaw,
    titleFormatted: codeforcesDescriptionFormat(titleRaw),
    timeLimit,
    memoryLimit,
    problemStatementRaw,
    problemStatementFormatted: codeforcesDescriptionFormat(problemStatementRaw),
    inputStatementRaw,
    inputStatementFormatted: codeforcesDescriptionFormat(inputStatementRaw),
    outputStatementRaw,
    outputStatementFormatted: codeforcesDescriptionFormat(outputStatementRaw),
    examplesRaw,
    examplesFormatted: codeforcesInputFormat(examplesRaw),
    noteRaw,
    noteFormatted: codeforcesDescriptionFormat(noteRaw),
  };
}

export function getQuestionInfo(url: string) {
  const existing = inFlight.get(url);
  if (existing) return existing;

  const promise = fetchProblemDetails(url).finally(() => inFlight.delete(url));
  inFlight.set(url, promise);
  return promise;
}
