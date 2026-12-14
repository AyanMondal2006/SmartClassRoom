import { it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import Assistant from "./Assistant";
import { api } from "../lib/api";

vi.mock("../lib/api", () => ({
  api: { post: vi.fn(), get: vi.fn(), delete: vi.fn() },
  errorMessage: (e) => e.message,
  useApi: () => ({
    data: {
      aiEnabled: true,
      mentorEnabled: true,
      courses: [{ _id: "math", title: "Math", code: "MTH" }],
      items: [{ _id: "first", data: { title: "Saved chat" } }],
    },
    reload: vi.fn(),
  }),
}));
it("asks without a course, resumes a saved chat and clears context on course changes", async () => {
  const turn = {
    question: "Help with DSA",
    answer: "Try **arrays** first.",
    threadId: "first",
    sources: [],
  };
  api.post.mockResolvedValue({ data: turn });
  api.get.mockResolvedValue({
    data: { item: { data: { course: "", turns: [turn] } } },
  });
  render(<Assistant />);
  const input = screen.getByLabelText("Your study question");
  fireEvent.change(input, { target: { value: turn.question } });
  fireEvent.change(screen.getByLabelText("Response style"), {
    target: { value: "Brief" },
  });
  fireEvent.click(screen.getByLabelText("Send question"));
  await screen.findByText("arrays");
  expect(api.post).toHaveBeenCalledWith(
    "/ai/ask",
    expect.objectContaining({
      course: "",
      question: turn.question,
      style: "Brief",
    }),
  );
  fireEvent.click(screen.getByText("New chat"));
  expect(screen.queryByText("arrays")).toBeNull();
  fireEvent.click(screen.getByText("Saved chat"));
  await screen.findByText("arrays");
  fireEvent.change(input, { target: { value: "Example?" } });
  fireEvent.click(screen.getByLabelText("Send question"));
  await screen.findAllByText("arrays");
  expect(api.post).toHaveBeenLastCalledWith(
    "/ai/ask",
    expect.objectContaining({ threadId: "first" }),
  );
  fireEvent.change(screen.getByLabelText("Filter by course"), {
    target: { value: "math" },
  });
  expect(screen.queryByText("arrays")).toBeNull();
});

it("the mentor opens a clean conversation, resumes a thread, and confirms deletion", async () => {
  const confirm = vi
    .spyOn(window, "confirm")
    .mockReturnValueOnce(false)
    .mockReturnValue(true);
  const turn = {
    question: "Old topic",
    answer: "Mentor reply",
    style: "Brief",
  };
  api.get.mockResolvedValue({ data: { item: { data: { turns: [turn] } } } });
  api.post.mockResolvedValue({
    data: { question: "More", answer: "Next reply", threadId: "first" },
  });
  api.delete.mockResolvedValue({});
  render(<Assistant mentor />);
  expect(screen.queryByText("Mentor reply")).toBeNull();
  fireEvent.click(screen.getByText("Saved chat"));
  await screen.findByText("Mentor reply");
  expect(api.get).toHaveBeenLastCalledWith("/workspace/tutor/chats/first");
  fireEvent.change(screen.getByLabelText("Your study question"), {
    target: { value: "More" },
  });
  fireEvent.click(screen.getByLabelText("Send question"));
  await screen.findByText("Next reply");
  expect(api.post).toHaveBeenLastCalledWith(
    "/workspace/tutor",
    expect.objectContaining({
      mode: "mentor",
      text: "More",
      threadId: "first",
      style: "Brief",
    }),
  );
  fireEvent.click(screen.getByLabelText("Delete Saved chat"));
  expect(api.delete).not.toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText("Delete Saved chat"));
  await screen.findByText("Help me improve my DSA");
  expect(api.delete).toHaveBeenCalledWith("/workspace/tutor/chats/first");
  expect(screen.queryByText("Next reply")).toBeNull();
  confirm.mockRestore();
});
