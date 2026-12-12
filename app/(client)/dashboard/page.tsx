"use client";

import axios from "axios";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useUser } from "@clerk/nextjs";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import QuestionCard from "@/components/questions/QuestionCard";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { Plus, RefreshCcw, Search } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import AppShell from "@/components/layouts/app-shell";
import { toast } from "sonner";
import { useDispatch } from "react-redux";
import { Spinner } from "@/components/ui/spinner";
import {
  addQuestionToStoreFront,
  markQuestionAsDeleting,
  removeQuestionFromStore,
  selectQuestions,
  setQuestionsInStore,
  toggleBookmarkInQuestion,
} from "@/lib/features/questions/questionSlice";
import { useAppSelector } from "@/lib/hooks";

const MAX_PER_PAGE_QUESTION = 9;

// Page numbers to show, with "..." where the run skips.
function pageTokens(current: number, total: number): (number | "...")[] {
  const pages =
    total <= 7
      ? Array.from({ length: total }, (_, i) => i + 1)
      : [...new Set([1, total, current - 1, current, current + 1])]
          .filter((page) => page >= 1 && page <= total)
          .sort((a, b) => a - b);

  const tokens: (number | "...")[] = [];
  pages.forEach((page, index) => {
    if (index > 0 && page - pages[index - 1] > 1) tokens.push("...");
    tokens.push(page);
  });
  return tokens;
}

function DashboardContent() {
  const { isLoaded, isSignedIn } = useUser();
  const dispatch = useDispatch();
  const router = useRouter();
  const searchParams = useSearchParams();
  const pageNumber = Math.max(
    1,
    parseInt(searchParams.get("page") || "1", 10) || 1,
  );

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [searchInput, setSearchInput] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [totalQuestions, setTotalQuestions] = useState<number>(0);
  const [refreshKey, setRefreshKey] = useState<number>(0);

  const totalPages = Math.ceil(totalQuestions / MAX_PER_PAGE_QUESTION);

  const questions = useAppSelector(selectQuestions);
  const [newQuestionLink, setNewQuestionLink] = useState<string>("");
  const [isAddingQuestion, setIsAdding] = useState<boolean>(false);

  const setPageNumber = useCallback(
    (page: number) => {
      router.push(`/dashboard?page=${page}`);
    },
    [router],
  );

  const refresh = useCallback(() => {
    setRefreshKey((key) => key + 1);
  }, []);

  const handleQuestionRemove = useCallback(
    async (questionId: string) => {
      try {
        dispatch(markQuestionAsDeleting(questionId));
        const res = await axios.delete(`/api/questions/${questionId}/remove`);

        if (res.status !== 200) {
          throw new Error("Error removing question");
        }

        toast.success("Question removed successfully!");
        dispatch(removeQuestionFromStore(questionId));
        setTotalQuestions((prev) => Math.max(0, prev - 1));
        refresh();

        return true;
      } catch {
        toast.error("Failed to remove question. Please try again.");
        throw new Error("Error removing question");
      }
    },
    [dispatch, refresh],
  );

  const handleQuestionAdd = useCallback(async () => {
    setIsAdding(true);
    try {
      toast.loading("Adding question...");

      const res = await axios.put(`/api/questions/add`, {
        questionUrl: newQuestionLink,
      });

      toast.dismiss();
      toast.success("Question added successfully!");
      setNewQuestionLink("");
      dispatch(addQuestionToStoreFront(res.data.question));
      setPageNumber(1);
      refresh();

      return true;
    } catch (err) {
      toast.dismiss();
      const message = axios.isAxiosError(err)
        ? err.response?.data?.error
        : undefined;
      toast.error(message || "Failed to add question. Please try again.");
      return false;
    } finally {
      setIsAdding(false);
    }
  }, [newQuestionLink, dispatch, refresh, setPageNumber]);

  const handleSync = useCallback(async () => {
    setIsSyncing(true);
    try {
      toast.loading("Syncing submissions...");
      await axios.post("/api/questions/add-many");

      setPageNumber(1);
      refresh();

      toast.dismiss();
      toast.success("Synced successfully!");
    } catch (err) {
      toast.dismiss();
      const message = axios.isAxiosError(err)
        ? err.response?.data?.error
        : undefined;
      toast.error(message || "Failed to sync. Please try again.");
      console.error("Error syncing questions:", err);
    } finally {
      setIsSyncing(false);
    }
  }, [refresh, setPageNumber]);

  // Debounce typing so search does not hit the API on every keystroke.
  useEffect(() => {
    const id = setTimeout(() => setSearchQuery(searchInput.trim()), 300);
    return () => clearTimeout(id);
  }, [searchInput]);

  // A new search starts from the first page.
  useEffect(() => {
    if (searchQuery === "") return;
    router.replace("/dashboard?page=1");
  }, [searchQuery, router]);

  // Only run API calls after Clerk user state is loaded and user is signed in
  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;

    setIsLoading(true);
    let cancelled = false;

    axios
      .get(
        `/api/questions/?page=${pageNumber}&q=${encodeURIComponent(searchQuery)}`,
      )
      .then((response) => {
        if (cancelled) return;
        dispatch(setQuestionsInStore(response.data.questions));
        setTotalQuestions(response.data.totalQuestions);
      })
      .catch((error) => {
        console.error("Error fetching questions:", error);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isLoaded, isSignedIn, pageNumber, searchQuery, refreshKey, dispatch]);

  // A hand-edited or stale page number should not leave the user on a blank page.
  useEffect(() => {
    if (!isLoading && totalPages > 0 && pageNumber > totalPages) {
      router.replace(`/dashboard?page=${totalPages}`);
    }
  }, [isLoading, totalPages, pageNumber, router]);

  const bookmarkToggle = async (questionId: string) => {
    const current = questions.find((q) => q.questionId === questionId);
    if (!current) return;

    const next = !current.bookmarked;
    dispatch(toggleBookmarkInQuestion(questionId));
    try {
      const response = await axios.patch(
        `api/questions/${questionId}/bookmark`,
        { bookmarked: next },
      );
      if (response.status !== 200) {
        throw new Error(`Failed to toggle bookmark: ${response.status}`);
      }
    } catch (error) {
      dispatch(toggleBookmarkInQuestion(questionId));
      toast.error("Connection failed. Bookmark not saved.");
      console.error("Error toggling bookmark:", error);
    }
  };

  return (
    <AppShell>
      {isSyncing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
          <div
            className="flex flex-col items-center gap-4 text-center"
            role="status"
            aria-live="assertive"
          >
            <Spinner className="h-12 w-12 text-white" />
            <div className="space-y-1">
              <p className="text-white text-lg font-semibold">
                Syncing questions
              </p>
              <p className="text-neutral-200">
                Please wait while we are syncing. Do not refresh the page.
              </p>
              <p className="text-neutral-200">This may take a few minutes</p>
            </div>
          </div>
        </div>
      )}
      <div className="space-y-8">
        {/* Header */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-4">
            <h1 className="text-3xl sm:text-4xl font-bold text-white tracking-tight">
              Problem Dashboard
            </h1>
            <div className="flex items-center gap-2 flex-1 max-w-md">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-neutral-400" />
                <Input
                  type="text"
                  placeholder="Search questions..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  className="pl-10 w-full"
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Input
                type="text"
                placeholder="Enter problem URL..."
                value={newQuestionLink}
                onChange={(e) => setNewQuestionLink(e.target.value)}
                className="w-80"
              />
              <Button
                onClick={handleQuestionAdd}
                disabled={isAddingQuestion || !newQuestionLink}
                className="bg-blue-600 hover:bg-blue-700 text-white shrink-0"
                size="icon"
              >
                <Plus className="h-4 w-4" />
              </Button>
              {totalQuestions > 0 && (
                <Button
                  onClick={handleSync}
                  disabled={isSyncing}
                  className="bg-neutral-600 hover:bg-neutral-700 text-white shrink-0"
                  size="icon"
                  aria-label="Sync submissions"
                >
                  <RefreshCcw className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
          <p className="text-neutral-400">
            Track your progress across {totalQuestions} problems
          </p>
        </div>

        {/* Questions Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {isLoading && questions.length === 0
            ? [...Array(9)].map((_, i) => (
                <Card
                  key={i}
                  className="border-white/10 bg-neutral-950 text-white shadow-none"
                >
                  <CardHeader>
                    <Skeleton className="h-6 w-3/4 bg-white/10 rounded-lg" />
                    <Skeleton className="h-4 w-1/2 bg-white/10 rounded-lg" />
                  </CardHeader>
                  <CardContent>
                    <Skeleton className="h-20 w-full bg-white/10 rounded-lg" />
                  </CardContent>
                </Card>
              ))
            : questions.map((q) => (
                <QuestionCard
                  key={q.questionId}
                  question={q}
                  onBookmarkToggle={bookmarkToggle}
                  onRemove={handleQuestionRemove}
                />
              ))}
        </div>

        {/* pagination */}
        {totalPages > 0 && (
          <Pagination>
            <PaginationContent>
              {pageNumber > 1 && (
                <PaginationItem>
                  <PaginationPrevious
                    href="#"
                    onClick={() => setPageNumber(pageNumber - 1)}
                  />
                </PaginationItem>
              )}
              {pageTokens(pageNumber, totalPages).map((token, index) =>
                token === "..." ? (
                  <PaginationItem key={`gap-${index}`}>
                    <PaginationEllipsis />
                  </PaginationItem>
                ) : (
                  <PaginationItem key={token}>
                    <PaginationLink
                      href="#"
                      isActive={token === pageNumber}
                      onClick={() => setPageNumber(token)}
                    >
                      {token}
                    </PaginationLink>
                  </PaginationItem>
                ),
              )}
              {pageNumber < totalPages && (
                <PaginationItem>
                  <PaginationNext
                    className="cursor-pointer"
                    onClick={() => setPageNumber(pageNumber + 1)}
                  />
                </PaginationItem>
              )}
            </PaginationContent>
          </Pagination>
        )}

        {/* Empty State */}
        {!isLoading && questions.length === 0 && (
          <div className="flex flex-col items-center justify-center py-24 space-y-6">
            {searchQuery ? (
              <>
                <p className="text-neutral-400 text-xl">
                  No questions match &quot;{searchQuery}&quot;
                </p>
                <p className="text-neutral-500 text-sm">
                  Try a different search.
                </p>
              </>
            ) : (
              <>
                <p className="text-neutral-400 text-xl">No questions found</p>
                <div className="flex flex-col items-center gap-3">
                  <Button
                    onClick={handleSync}
                    disabled={isSyncing}
                    className="bg-white hover:bg-white/80 text-black px-8 py-6 text-lg"
                  >
                    <RefreshCcw className="h-5 w-5 mr-2" />
                    Sync Now
                  </Button>
                  <p className="text-neutral-500 text-sm">
                    Try syncing to see new questions
                  </p>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <AppShell>
          <div className="space-y-8">
            <div className="space-y-2">
              <Skeleton className="h-10 w-64 bg-white/5 rounded-lg" />
              <Skeleton className="h-6 w-96 bg-white/5 rounded-lg" />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[...Array(9)].map((_, i) => (
                <Card
                  key={i}
                  className="border-white/10 bg-neutral-950 text-white shadow-none"
                >
                  <CardHeader>
                    <Skeleton className="h-6 w-3/4 bg-white/10 rounded-lg" />
                    <Skeleton className="h-4 w-1/2 bg-white/10 rounded-lg" />
                  </CardHeader>
                  <CardContent>
                    <Skeleton className="h-20 w-full bg-white/10 rounded-lg" />
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </AppShell>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
