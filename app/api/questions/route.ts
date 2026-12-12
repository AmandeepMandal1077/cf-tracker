import prisma from "@/lib/prisma";
import { auth } from "@clerk/nextjs/server";
import { NextRequest } from "next/server";

const MAX_PER_PAGE_QUESTION = 9;

export async function GET(req: NextRequest) {
  const { userId } = await auth();

  if (!userId) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
    });
  }

  const pageNumber = Math.max(
    1,
    parseInt(req.nextUrl.searchParams.get("page") || "1", 10) || 1,
  );
  const search = (req.nextUrl.searchParams.get("q") || "").trim();

  const where = {
    userId,
    verdict: { not: "Dismissed" },
    ...(search
      ? {
          question: {
            name: { contains: search, mode: "insensitive" as const },
          },
        }
      : {}),
  };

  try {
    const [questions, totalQuestions] = await prisma.$transaction([
      prisma.userQuestions.findMany({
        where,
        select: {
          userId: true,
          questionId: true,
          verdict: true,
          bookmarked: true,
          createdAt: true,
          question: {
            select: {
              id: true,
              platform: true,
              name: true,
              link: true,
              rating: true,
              tags: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
        skip: (pageNumber - 1) * MAX_PER_PAGE_QUESTION,
        take: MAX_PER_PAGE_QUESTION,
      }),
      prisma.userQuestions.count({ where }),
    ]);

    return new Response(JSON.stringify({ questions, totalQuestions }), {
      status: 200,
    });
  } catch (err) {
    console.error("Error fetching questions:", err);
    return new Response(JSON.stringify({ error: "Internal Server Error" }), {
      status: 500,
    });
  }
}
