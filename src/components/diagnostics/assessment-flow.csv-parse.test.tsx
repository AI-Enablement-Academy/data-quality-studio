import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AssessmentFlow } from "@/components/diagnostics/assessment-flow";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/diagnostics/storage", () => ({ loadDraft: () => null, saveDraft: vi.fn() }));

function csvFile(name: string, content: string) {
  const file = new File([content], name, { type: "text/csv" });
  Object.defineProperty(file, "text", { value: () => Promise.resolve(content) });
  return file;
}

// One change event per key; much cheaper than userEvent.type on a busy machine.
function type(label: string, text: string) {
  const field = screen.getByLabelText<HTMLTextAreaElement>(label);
  for (const key of text) fireEvent.change(field, { target: { value: field.value + key } });
}

describe("AssessmentFlow CSV evidence", () => {
  afterEach(() => vi.restoreAllMocks());

  it("parses each uploaded file once, however many keys are typed", async () => {
    const user = userEvent.setup();
    const split = vi.spyOn(String.prototype, "split");
    const parses = () =>
      split.mock.calls.filter(([separator]) => String(separator) === String(/\r?\n/)).length;

    render(<AssessmentFlow productType="dq" />);
    await user.click(screen.getByRole("button", { name: "3. Evidence" }));
    const upload = screen.getByLabelText("Upload CSV evidence");

    await user.upload(upload, [csvFile("a.csv", "id,id\n1,2"), csvFile("b.csv", "id,v\n1,2")]);
    await screen.findByText("b.csv");
    type("Metric definition notes", "excludes test rows");
    type("Workflow notes", "manual export");
    expect(parses()).toBe(2);

    await user.click(screen.getByRole("button", { name: "Remove a.csv" }));
    await user.upload(upload, csvFile("a.csv", "new,header\n1,2"));
    await screen.findByText("a.csv");
    type("Metric definition notes", " again");
    expect(parses()).toBe(3);
  }, 30_000); // counts, not time: jsdom role queries are slow on a loaded CI box
});
