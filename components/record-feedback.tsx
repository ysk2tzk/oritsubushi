"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";

type Feedback = { href: string; message: string };
type ReturnWithFeedback = (href: string, message: string) => void;

const RecordFeedbackContext = createContext<ReturnWithFeedback | null>(null);

export function RecordFeedbackProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [pending, setPending] = useState<Feedback | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  useEffect(() => {
    if (pending && pathname === pending.href) {
      setFeedback(pending);
      setPending(null);
      // Refresh the destination so cached lists also reflect the saved record.
      router.refresh();
    }
  }, [pathname, pending, router]);

  useEffect(() => {
    if (!feedback) {
      return;
    }
    if (pathname !== feedback.href) {
      setFeedback(null);
      return;
    }

    const timer = window.setTimeout(() => setFeedback(null), 4000);
    return () => window.clearTimeout(timer);
  }, [pathname, feedback]);

  function returnWithFeedback(href: string, message: string) {
    setFeedback(null);
    setPending({ href, message });
    router.replace(href);
  }

  return (
    <RecordFeedbackContext.Provider value={returnWithFeedback}>
      {children}
      <div className="record-feedback" role="status" aria-live="polite" aria-atomic="true">
        {feedback && pathname === feedback.href ? (
          <div className="record-feedback-message">{feedback.message}</div>
        ) : null}
      </div>
    </RecordFeedbackContext.Provider>
  );
}

export function useRecordFeedback() {
  const returnWithFeedback = useContext(RecordFeedbackContext);
  if (!returnWithFeedback) {
    throw new Error("RecordFeedbackProvider is required.");
  }
  return returnWithFeedback;
}
