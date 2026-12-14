import { useEffect, useRef, useState } from "react";
import { CheckCircle2, LoaderCircle, Circle } from "lucide-react";
import { api } from "../lib/api";

export function useReviewProgress() {
  const request = useRef(null);
  const [progress, setProgress] = useState(null);
  useEffect(() => () => request.current?.abort(), []);
  async function run(url, body, title, steps, fallback) {
    const controller = new AbortController();
    request.current = controller;
    const show = (fraction) => setProgress({ title, steps, fraction });
    show(0);
    try {
      const { data } = await api.post(url, body, {
        signal: controller.signal,
        onUploadProgress: ({ progress }) => {
          if (request.current === controller) show(progress || 0);
        },
      });
      if (!controller.signal.aborted) return data;
    } catch (error) {
      if (controller.signal.aborted) return;
      if (!fallback || (error.response && error.response.status < 500))
        throw error;
      setProgress({
        title,
        steps: [
          "Contact server",
          "Checking resume in this browser",
          "Display ATS report",
        ],
        fraction: 1,
      });
      try {
        const result = await fallback(controller.signal);
        if (!controller.signal.aborted) return result;
      } catch (localError) {
        if (!controller.signal.aborted) throw localError;
      }
    } finally {
      request.current = null;
      setProgress(null);
    }
  }
  return {
    run,
    dialog: progress && (
      <Progress {...progress} cancel={() => request.current?.abort()} />
    ),
  };
}

function Progress({ title, steps, fraction, cancel }) {
  const ref = useRef(null);
  useEffect(() => {
    const node = ref.current;
    node.showModal();
    return () => node.close();
  }, []);
  const waiting = fraction >= 1;
  return (
    <dialog
      className="resume-progress"
      ref={ref}
      aria-label={title}
      onCancel={cancel}
    >
      <h2>{title}</h2>
      <progress
        aria-label={waiting ? steps[1] : steps[0]}
        max="1"
        value={waiting ? undefined : fraction}
      />
      <p role="status">
        {waiting ? steps[1] : Math.round(fraction * 100) + "% uploaded"}
      </p>
      <ol>
        {steps.map((step, i) => {
          const active = i === Number(waiting);
          const Icon = active ? LoaderCircle : i === 0 ? CheckCircle2 : Circle;
          return (
            <li key={step} aria-current={active ? "step" : undefined}>
              <Icon className={active ? "spin" : ""} size={19} />
              {step}
            </li>
          );
        })}
      </ol>
      <button type="button" onClick={cancel}>
        Cancel
      </button>
    </dialog>
  );
}
