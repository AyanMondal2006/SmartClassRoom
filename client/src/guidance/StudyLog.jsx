import { useState } from "react";
import { Button, ErrorBox, Modal } from "../components/ui";
import { api, errorMessage } from "../lib/api";
import { useUI } from "../context/UI";
export default function StudyLog({ block, onClose, onSaved }) {
  const [minutes, setMinutes] = useState(block.minutes),
    [requestId] = useState(() => crypto.randomUUID()),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const { toast } = useUI();
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api.post("/guidance/study-sessions", {
        task: block.task,
        minutes: Number(minutes),
        requestId,
      });
      toast("Study time saved. Your remaining plan has been updated.");
      onSaved();
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Log study time" onClose={onClose}>
      <form className="checkpoint-form" onSubmit={submit}>
        <p>{block.title}</p>
        <label className="guide-field">
          Minutes you actually studied today
          <input
            type="number"
            required
            min="1"
            max="120"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
          />
        </label>
        <ErrorBox message={error} />
        <div className="guide-actions">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            Save study time
          </Button>
        </div>
      </form>
    </Modal>
  );
}
