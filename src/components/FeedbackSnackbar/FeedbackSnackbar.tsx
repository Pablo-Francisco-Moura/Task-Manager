"use client";

import { useFeedbackStore } from "@/store/feedbackStore";
import Alert from "@mui/material/Alert";
import Snackbar from "@mui/material/Snackbar";
import { useCallback, useEffect, useRef, useState } from "react";

const AUTO_HIDE_DURATION = 5000;

export function FeedbackSnackbar() {
  const message = useFeedbackStore((state) => state.message);
  const severity = useFeedbackStore((state) => state.severity);
  const open = useFeedbackStore((state) => state.open);
  const closeFeedback = useFeedbackStore((state) => state.closeFeedback);
  const [progress, setProgress] = useState(100);
  const remainingRef = useRef(AUTO_HIDE_DURATION);
  const startedAtRef = useRef(0);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearCountdown = useCallback(() => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    if (intervalRef.current) clearInterval(intervalRef.current);
    timeoutRef.current = null;
    intervalRef.current = null;
  }, []);

  const startCountdown = useCallback(() => {
    clearCountdown();
    startedAtRef.current = Date.now();
    timeoutRef.current = setTimeout(() => {
      setProgress(0);
      closeFeedback();
    }, remainingRef.current);
    intervalRef.current = setInterval(() => {
      const elapsed = Date.now() - startedAtRef.current;
      setProgress(
        Math.max(0, ((remainingRef.current - elapsed) / AUTO_HIDE_DURATION) * 100),
      );
    }, 40);
  }, [clearCountdown, closeFeedback]);

  const pauseCountdown = useCallback(() => {
    if (!timeoutRef.current) return;
    remainingRef.current = Math.max(
      0,
      remainingRef.current - (Date.now() - startedAtRef.current),
    );
    setProgress((remainingRef.current / AUTO_HIDE_DURATION) * 100);
    clearCountdown();
  }, [clearCountdown]);

  useEffect(() => {
    if (!open) return;
    remainingRef.current = AUTO_HIDE_DURATION;
    setProgress(100);
    startCountdown();
    return clearCountdown;
  }, [clearCountdown, message, open, startCountdown]);

  const resumeCountdown = useCallback(() => {
    if (remainingRef.current > 0) startCountdown();
  }, [startCountdown]);

  return (
    <Snackbar
      open={open}
      onClose={closeFeedback}
      anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
    >
      <Alert
        onClose={closeFeedback}
        onMouseEnter={pauseCountdown}
        onMouseLeave={resumeCountdown}
        onFocusCapture={pauseCountdown}
        onBlurCapture={resumeCountdown}
        severity={severity}
        variant="filled"
        role={severity === "error" ? "alert" : "status"}
        sx={{
          position: "relative",
          overflow: "hidden",
          width: "100%",
          "&::after": {
            position: "absolute",
            right: 0,
            bottom: 0,
            left: 0,
            height: "3px",
            width: `${progress}%`,
            backgroundColor: "rgba(255, 255, 255, 0.6)",
            content: '""',
            transition: "width 40ms linear",
          },
        }}
      >
        {message}
      </Alert>
    </Snackbar>
  );
}
