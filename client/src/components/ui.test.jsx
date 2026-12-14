import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { FormModal, DataState, Button } from "./ui";
describe("integrated form states", () => {
  it("displays backend validation errors and keeps user input for correction", async () => {
    const onSubmit = vi.fn().mockRejectedValue({
      response: { data: { error: { message: "Timetable conflict" } } },
    });
    render(
      <FormModal
        title="Schedule class"
        fields={[{ name: "title", label: "Class name", required: true }]}
        onClose={() => {}}
        onSubmit={onSubmit}
      />,
    );
    fireEvent.change(screen.getByLabelText("Class name"), {
      target: { value: "Signals" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByRole("alert");
    expect(screen.getByRole("alert")).toHaveTextContent("Timetable conflict");
    expect(screen.getByLabelText("Class name")).toHaveValue("Signals");
  });
  it("preserves boolean checkbox values and calls the mutation with form data", async () => {
    const onSubmit = vi.fn();
    render(
      <FormModal
        title="Publish grade"
        fields={[
          {
            name: "published",
            label: "Publish",
            type: "checkbox",
            default: false,
          },
        ]}
        onClose={() => {}}
        onSubmit={onSubmit}
      />,
    );
    fireEvent.click(screen.getByLabelText("Publish"));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({ published: true }),
    );
  });
  it("prevents duplicate form submission while waiting for the server", async () => {
    let resolve;
    const onSubmit = vi.fn(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    render(
      <FormModal
        title="Save record"
        fields={[]}
        onClose={() => {}}
        onSubmit={onSubmit}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    resolve();
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Save changes" }),
      ).toBeEnabled(),
    );
  });
  it("shows error and retry instead of silently rendering missing data", () => {
    const retry = vi.fn();
    render(
      <DataState
        resource={{ error: "Unable to connect", reload: retry, loading: false }}
      >
        <span>Private data</span>
      </DataState>,
    );
    expect(screen.queryByText("Private data")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalledOnce();
  });
});
