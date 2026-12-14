import { describe, it, expect, vi, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import Intake from "./Intake";
import { catalog as getCatalog } from "../../../server/src/guidance/curriculum.js";
import { api } from "../lib/api";
const catalog = getCatalog();
afterEach(() => vi.restoreAllMocks());
const click = (label) =>
  fireEvent.click(screen.getByRole("button", { name: label }));
function openTopics() {
  click("Engineering");
  fireEvent.change(screen.getByLabelText("Branch or discipline"), {
    target: { value: "electronics" },
  });
  click("Continue");
}
describe("student learning profile", () => {
  it("collects branch, goal, individual current skills, workload and explicit alert opt-in", async () => {
    const save = vi.spyOn(api, "put").mockResolvedValue({}),
      done = vi.fn();
    render(<Intake catalog={catalog} onSaved={done} onExit={() => {}} />);
    openTopics();
    click(/Digital logic & chip design/);
    fireEvent.click(screen.getByLabelText("Verilog modelling"));
    click("Continue");
    click("Prepare for a role");
    click("Music");
    click("Continue");
    fireEvent.change(screen.getByLabelText("Study hours per week"), {
      target: { value: "5" },
    });
    expect(
      screen.getByLabelText(/Notify me in SmartClassroom/),
    ).not.toBeChecked();
    fireEvent.click(screen.getByLabelText(/Notify me in SmartClassroom/));
    click("Build my roadmap");
    await waitFor(() => expect(done).toHaveBeenCalledOnce());
    expect(save).toHaveBeenCalledWith(
      "/guidance/profile",
      expect.objectContaining({
        field: "engineering",
        branch: "electronics",
        year: 1,
        interests: ["chips"],
        familiar: ["chips.module"],
        weeklyHours: 5,
        alerts: true,
        priority: "Career preparation",
        hobbies: ["Music"],
      }),
    );
  });
  it("prevents an empty topic choice and cleans prior knowledge when a topic is removed", () => {
    render(<Intake catalog={catalog} onSaved={() => {}} onExit={() => {}} />);
    openTopics();
    click("Continue");
    expect(screen.getByRole("alert")).toHaveTextContent("at least one topic");
    click(/Embedded systems & electronics/);
    fireEvent.click(screen.getByLabelText("Digital logic"));
    click(/Embedded systems & electronics/);
    click(/Embedded systems & electronics/);
    expect(screen.getByLabelText("Digital logic")).not.toBeChecked();
  });
  it("keeps entered preferences available after a failed save", async () => {
    vi.spyOn(api, "put").mockRejectedValue(new Error("Server unavailable"));
    const profile = {
      field: "engineering",
      branch: "electronics",
      year: 2,
      goal: "portfolio",
      interests: ["chips"],
      familiar: [],
      weeklyHours: 3,
      days: [1],
      region: "Kolkata",
      openingTypes: ["internship"],
      alerts: false,
    };
    render(
      <Intake
        catalog={catalog}
        profile={profile}
        onSaved={() => {}}
        onExit={() => {}}
      />,
    );
    click("Continue");
    click("Continue");
    click("Plan my week");
    click("Continue");
    click("Save changes");
    await screen.findByRole("alert");
    expect(screen.getByLabelText("Where would you like to work?")).toHaveValue(
      "Kolkata",
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Server unavailable");
  });
});
