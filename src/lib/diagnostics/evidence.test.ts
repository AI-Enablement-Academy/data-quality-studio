import { describe, expect, it } from "vitest";

import { summarizeEvidence } from "@/lib/diagnostics/evidence";
import { AssessmentInput } from "@/lib/diagnostics/types";

const baseInput: AssessmentInput = {
  productType: "dq",
  scopeType: "use_case",
  useCaseKey: "operational_reporting",
  answers: {},
  evidence: {
    csvFiles: [],
    metricDefinitionText: "",
    workflowNotesText: "",
  },
};

describe("summarizeEvidence", () => {
  it("detects duplicate CSV headers and text-based source conflict cues", () => {
    const summary = summarizeEvidence({
      ...baseInput,
      evidence: {
        csvFiles: [
          {
            fileName: "reporting.csv",
            content: "employee_id,level,level,status\n1,L3,L3,active",
          },
        ],
        metricDefinitionText: "Finance vs operations keeps surfacing in reporting debates.",
        workflowNotesText: "The team manually joins ATS and payroll extracts every month.",
      },
    });

    expect(summary.tags.join(" ")).toMatch(/duplicate-columns/);
    expect(summary.tags.join(" ")).toMatch(/record-conflict/);
    expect(summary.dimensionAdjustments.record_reliability).toBeGreaterThan(0);
    expect(summary.notes.length).toBeGreaterThan(1);
  });

  it("gives the same summary for reused file objects as for freshly parsed ones", () => {
    const file = (fileName: string, content: string) => ({ fileName, content });
    const wide = Array.from({ length: 36 }, (_, index) => `c${index}`).join(",");
    const duplicate = file("a.csv", "\uFEFFid,id,,v\r\n1,2,3,4");
    const blank = file("blank.csv", "  \r\n\r\n ");

    let csvFiles = [duplicate, blank];
    const steps = [
      () => csvFiles,
      () => csvFiles.filter((item) => item !== duplicate), // remove
      () => [...csvFiles, file("a.csv", wide)], // same name, new content
      () => [...csvFiles, file("c.csv", 'a,"unterminated\ra,a')], // add
    ];

    for (const step of steps) {
      csvFiles = step();
      const input = { ...baseInput, evidence: { ...baseInput.evidence, csvFiles } };
      const fresh = summarizeEvidence(structuredClone(input));
      expect(summarizeEvidence(input)).toEqual(fresh);
      expect(summarizeEvidence(input)).toEqual(fresh);
    }
  });
});
