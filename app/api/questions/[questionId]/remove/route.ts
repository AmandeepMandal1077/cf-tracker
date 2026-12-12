import prisma from "@/lib/prisma";
import { auth } from "@clerk/nextjs/server";

// Removing keeps the row as "Dismissed" so the next sync does not re-add it.
export async function DELETE(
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

  try {
    await prisma.userQuestions.update({
      where: { userId_questionId: { userId, questionId } },
      data: { verdict: "Dismissed" },
    });
    return new Response(JSON.stringify({ success: true }), { status: 200 });
  } catch (err) {
    console.error("Error removing question:", err);
    return new Response(JSON.stringify({ error: "Unable to remove question" }), {
      status: 500,
    });
  }
}
