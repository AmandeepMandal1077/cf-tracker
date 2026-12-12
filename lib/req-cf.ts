import { auth } from "@clerk/nextjs/server";
import { ratelimiter } from "./rate-limiter";
import axios from "axios";
import prisma from "./prisma";

export type CodeforcesSubmission = {
  creationTimeSeconds: number;
  verdict?: string;
  problem: {
    contestId?: number;
    index: string;
    name: string;
    rating?: number;
    tags?: string[];
  };
};

type ProblemsetProblem = {
  contestId: number;
  index: string;
  name: string;
  rating?: number;
  tags?: string[];
};

export type UpSolveQuestion = {
  questionId: string;
  verdict: string;
  createdAt: Date;
  question: {
    name: string;
    rating: number | null;
    tags: string[];
    link: string;
  };
};

const PROBLEMSET_TTL = 6 * 60 * 60 * 1000;
let problemsetCache: { at: number; problems: ProblemsetProblem[] } | null = null;

async function fetchJson(url: string) {
  const response = await axios.get(url, { timeout: 20000 });
  if (response.data?.status !== "OK") {
    throw new Error(`Codeforces returned ${response.data?.status ?? "no data"}`);
  }
  return response.data.result;
}

// shortcut: cached in process memory only; fine while the free list fits in
// memory and a 6h stale copy is acceptable.
async function getProblemset() {
  if (problemsetCache && Date.now() - problemsetCache.at < PROBLEMSET_TTL) {
    return problemsetCache.problems;
  }

  const problems: ProblemsetProblem[] = await ratelimiter.schedule(() =>
    fetchJson("https://codeforces.com/api/problemset.problems").then(
      (result) => result.problems,
    ),
  );

  problemsetCache = { at: Date.now(), problems };
  return problems;
}

async function getUserHandle() {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { userHandle: true },
  });

  if (!user?.userHandle) throw new Error("User handle not set");
  return user.userHandle;
}

const RATING_TTL = 6 * 60 * 60 * 1000;
const ratingCache = new Map<string, { at: number; contestIds: Set<number> }>();

// shortcut: per-process cache; the list only changes after a rated contest.
async function getRatedContests(handle: string) {
  const cached = ratingCache.get(handle);
  if (cached && Date.now() - cached.at < RATING_TTL) return cached.contestIds;

  const rows: { contestId: number }[] = await ratelimiter.schedule(() =>
    fetchJson(
      `https://codeforces.com/api/user.rating?handle=${encodeURIComponent(handle)}`,
    ),
  );

  const contestIds = new Set(rows.map((row) => row.contestId));
  ratingCache.set(handle, { at: Date.now(), contestIds });
  return contestIds;
}

export async function getUserSubmissions() {
  const handle = await getUserHandle();

  return ratelimiter.schedule(async () => {
    try {
      return (await fetchJson(
        `https://codeforces.com/api/user.status?handle=${encodeURIComponent(handle)}`,
      )) as CodeforcesSubmission[];
    } catch (err) {
      console.error("Error fetching submissions from Codeforces:", err);
      throw err;
    }
  });
}

export async function fetchQuestionDetailsViaURL(questionUrl: unknown) {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");
  if (typeof questionUrl !== "string") return null;

  let pathname: string;
  try {
    const parsed = new URL(questionUrl);
    if (
      parsed.hostname !== "codeforces.com" &&
      parsed.hostname !== "www.codeforces.com"
    ) {
      return null;
    }
    pathname = parsed.pathname;
  } catch {
    return null;
  }

  const match = pathname.match(
    /\/(?:problemset\/problem|contest)\/(\d+)\/(?:problem\/)?([A-Za-z0-9]+)/,
  );
  if (!match) return null;

  const contestId = Number(match[1]);
  const index = match[2];

  const problems = await getProblemset();
  const problem = problems.find(
    (p) => p.contestId === contestId && p.index === index,
  );

  return problem ?? null;
}

/**
 * One upsolve problem per recently rated contest: the first problem after the
 * user's solved ones, and only if the user never submitted to it.
 */
export async function getUpSolveQuestions(
  submissions: CodeforcesSubmission[],
): Promise<UpSolveQuestion[]> {
  const attempted = new Set<string>();
  const solved = new Set<string>();
  const latestByContest = new Map<number, number>();
  // Contests the user actually failed something in, not just opened.
  const failedIn = new Set<number>();

  for (const submission of submissions) {
    const problem = submission.problem;
    if (!problem || problem.contestId == null) continue;

    const questionId = `${problem.contestId}_${problem.index}`;
    attempted.add(questionId);
    if (submission.verdict === "OK") solved.add(questionId);

    // shortcut: gym contests are not part of problemset.problems.
    if (problem.contestId >= 100000) continue;

    if (submission.verdict !== "OK") failedIn.add(problem.contestId);

    const previous = latestByContest.get(problem.contestId) ?? 0;
    latestByContest.set(
      problem.contestId,
      Math.max(previous, submission.creationTimeSeconds ?? 0),
    );
  }

  // Only contests that were rated for this user get an upsolve problem.
  const ratedContests = await getRatedContests(await getUserHandle());

  const recentContests = [...latestByContest.keys()]
    .filter(
      (contestId) => failedIn.has(contestId) && ratedContests.has(contestId),
    )
    .sort((a, b) => (latestByContest.get(b) ?? 0) - (latestByContest.get(a) ?? 0))
    .slice(0, 10);

  if (recentContests.length === 0) return [];

  const wanted = new Set(recentContests);
  const problems = await getProblemset();
  const byContest = new Map<number, ProblemsetProblem[]>();

  for (const problem of problems) {
    if (!wanted.has(problem.contestId)) continue;
    const list = byContest.get(problem.contestId) ?? [];
    list.push(problem);
    byContest.set(problem.contestId, list);
  }

  const out: UpSolveQuestion[] = [];
  for (const contestId of recentContests) {
    const contestProblems = (byContest.get(contestId) ?? []).sort((a, b) =>
      a.index.localeCompare(b.index),
    );

    // Walk in order: skip solved problems, stop at the first unsolved one.
    const next = contestProblems.find(
      (problem) => !solved.has(`${problem.contestId}_${problem.index}`),
    );
    if (!next) continue; // solved the whole contest

    const questionId = `${next.contestId}_${next.index}`;
    if (attempted.has(questionId)) continue; // already tracked as a failed problem

    out.push({
      questionId,
      verdict: "Unattempted",
      createdAt: new Date((latestByContest.get(contestId) ?? 0) * 1000),
      question: {
        name: next.name,
        rating: next.rating ?? null,
        tags: next.tags ?? [],
        link: `https://codeforces.com/problemset/problem/${next.contestId}/${next.index}`,
      },
    });
  }

  return out;
}
