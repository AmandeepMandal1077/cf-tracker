import prisma from "@/lib/prisma";
import { auth } from "@clerk/nextjs/server";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ questionId: string }> }
) {
  const { userId } = await auth();

  if (!userId) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
    });
  }
  const { questionId } = await params;
  if (!questionId) {
    return new Response(JSON.stringify({ error: "Missing questionId" }), {
      status: 400,
    });
  }

  const body = await req.json().catch(() => null);
  const bookmarked = body?.bookmarked;
  if (typeof bookmarked !== "boolean") {
    return new Response(
      JSON.stringify({ error: "bookmarked must be a boolean" }),
      { status: 400 }
    );
  }

  try {
    const updated = await prisma.userQuestions.update({
      where: { userId_questionId: { userId, questionId } },
      data: { bookmarked },
      select: { bookmarked: true },
    });
    return new Response(
      JSON.stringify({ success: true, bookmarked: updated.bookmarked }),
      { status: 200 }
    );
  } catch (err) {
    if ((err as { code?: string }).code === "P2025") {
      return new Response(JSON.stringify({ error: "Question not found" }), {
        status: 404,
      });
    }
    console.error("Error updating bookmark:", err);
    return new Response(
      JSON.stringify({ error: "Failed to update bookmark" }),
      { status: 500 }
    );
  }
}
