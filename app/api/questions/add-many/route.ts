import prisma from "@/lib/prisma";
import { getUserSubmissions, getUpSolveQuestions } from "@/lib/req-cf";
import { auth } from "@clerk/nextjs/server";

type Row = {
  questionId: string;
  verdict: string;
  createdAt: Date;
  name: string;
  link: string;
  rating: number | null;
  tags: string[];
};

export async function POST() {
  const { userId } = await auth();
  if (!userId) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
    });
  }

  let submissions;
  try {
    submissions = await getUserSubmissions();
  } catch (err) {
    console.error("Could not load Codeforces submissions:", err);
    return new Response(
      JSON.stringify({ error: "Could not fetch submissions from Codeforces" }),
      { status: 502 },
    );
  }

  try {
    submissions.sort(
      (a, b) => (b.creationTimeSeconds ?? 0) - (a.creationTimeSeconds ?? 0),
    );

    const seen = new Set<string>();
    const rows = new Map<string, Row>();
    const solved: string[] = [];

    for (const sub of submissions) {
      const problem = sub.problem;
      if (!problem || problem.contestId == null) continue;

      const questionId = `${problem.contestId}_${problem.index}`;
      if (seen.has(questionId)) continue;
      seen.add(questionId);

      // Any OK submission counts as solved, even if a later attempt failed.
      if (sub.verdict === "OK") {
        rows.delete(questionId);
        solved.push(questionId);
        continue;
      }

      rows.set(questionId, {
        questionId,
        verdict: sub.verdict ?? "UNKNOWN",
        createdAt: new Date((sub.creationTimeSeconds ?? 0) * 1000),
        name: problem.name,
        link: `https://codeforces.com/problemset/problem/${problem.contestId}/${problem.index}`,
        rating: problem.rating ?? null,
        tags: problem.tags ?? [],
      });
    }

    if (solved.length > 0) {
      await prisma.userQuestions.deleteMany({
        where: { userId, questionId: { in: solved }, bookmarked: false },
      });
      // Solved problems that are bookmarked stay in the list, marked solved.
      await prisma.userQuestions.updateMany({
        where: {
          userId,
          questionId: { in: solved },
          verdict: { notIn: ["OK", "Dismissed"] },
        },
        data: { verdict: "OK" },
      });
    }

    const data = [...rows.values()];

    if (data.length > 0) {
      await prisma.questionBank.createMany({
        data: data.map((row) => ({
          id: row.questionId,
          platform: "codeforces",
          name: row.name,
          link: row.link,
          rating: row.rating,
          tags: row.tags,
        })),
        skipDuplicates: true,
      });

      await prisma.userQuestions.createMany({
        data: data.map((row) => ({
          userId,
          questionId: row.questionId,
          verdict: row.verdict,
          bookmarked: false,
          createdAt: row.createdAt,
        })),
        skipDuplicates: true,
      });

      const byVerdict = new Map<string, string[]>();
      for (const row of data) {
        const ids = byVerdict.get(row.verdict) ?? [];
        ids.push(row.questionId);
        byVerdict.set(row.verdict, ids);
      }
      for (const [verdict, ids] of byVerdict) {
        await prisma.userQuestions.updateMany({
          where: {
            userId,
            questionId: { in: ids },
            verdict: { notIn: [verdict, "Dismissed"] },
          },
          data: { verdict },
        });
      }
    }
  } catch (err) {
    console.error("Error syncing submissions:", err);
    return new Response(JSON.stringify({ error: "Failed to sync submissions" }), {
      status: 500,
    });
  }

  // Upsolved problems are a bonus; never fail the sync for them.
  try {
    const upSolveQuestions = await getUpSolveQuestions(submissions);
    if (upSolveQuestions.length > 0) {
      await prisma.questionBank.createMany({
        data: upSolveQuestions.map((question) => ({
          id: question.questionId,
          platform: "codeforces",
          name: question.question.name,
          link: question.question.link,
          rating: question.question.rating,
          tags: question.question.tags,
        })),
        skipDuplicates: true,
      });
      await prisma.userQuestions.createMany({
        data: upSolveQuestions.map((question) => ({
          userId,
          questionId: question.questionId,
          verdict: question.verdict,
          bookmarked: false,
          createdAt: question.createdAt,
        })),
        skipDuplicates: true,
      });
    }
  } catch (err) {
    console.error("Error adding upsolve questions:", err);
  }

  return new Response(JSON.stringify({ success: true }), { status: 200 });
}
