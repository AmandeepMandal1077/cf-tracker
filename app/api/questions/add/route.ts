import prisma from "@/lib/prisma";
import { fetchQuestionDetailsViaURL } from "@/lib/req-cf";
import { auth } from "@clerk/nextjs/server";

export async function PUT(req: Request) {
  const { userId } = await auth();

  if (!userId) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
    });
  }

  const body = await req.json().catch(() => null);
  const questionUrl = body?.questionUrl;

  try {
    const problemDetails = await fetchQuestionDetailsViaURL(questionUrl);
    if (!problemDetails) {
      return new Response(
        JSON.stringify({ error: "Invalid or unknown Codeforces problem URL" }),
        { status: 400 },
      );
    }

    const problemId = `${problemDetails.contestId}_${problemDetails.index}`;

    const existing = await prisma.userQuestions.findUnique({
      where: { userId_questionId: { userId, questionId: problemId } },
      select: { verdict: true },
    });
    if (existing && existing.verdict !== "Dismissed") {
      return new Response(JSON.stringify({ error: "Question already exists" }), {
        status: 406,
      });
    }

    const question = await prisma.userQuestions.upsert({
      where: { userId_questionId: { userId, questionId: problemId } },
      update: { verdict: "Unattempted", bookmarked: true },
      create: {
        user: {
          connect: { id: userId },
        },
        bookmarked: true,
        createdAt: new Date(),
        verdict: "Unattempted",
        question: {
          connectOrCreate: {
            where: { id: problemId },
            create: {
              id: problemId,
              platform: "codeforces",
              name: problemDetails.name,
              link: `https://codeforces.com/problemset/problem/${problemDetails.contestId}/${problemDetails.index}`,
              rating: problemDetails.rating ?? null,
              tags: problemDetails.tags ?? [],
            },
          },
        },
      },
      include: {
        question: true,
      },
    });

    return new Response(JSON.stringify({ question }), { status: 200 });
  } catch (err) {
    console.error("Error adding question:", err);
    return new Response(JSON.stringify({ error: "Failed to add question" }), {
      status: 500,
    });
  }
}
