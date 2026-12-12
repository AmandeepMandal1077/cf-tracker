// Types inferred from prisma/schema.prisma

export interface UserQuestion {
  userId: string;
  questionId: string;
  verdict: string;
  bookmarked: boolean;
  createdAt: string | Date;
  // optional relation fields for convenience
  question?: Question;
}

export interface Question {
  id?: string;
  platform: string;
  name: string;
  link: string;
  rating?: number | null;
  tags?: string[];
  verdict: string;
  createdAt: string | Date;
  userId: string;
  bookmarked?: boolean;
  questionId?: string;
  problemStatement?: string;
}

export interface CodeforcesProblem {
  title: string;
  timeLimit: string;
  memoryLimit: string;
  statement: string;
  inputStatement: string;
  outputStatement: string;
  examples: string;
  note: string;
}
