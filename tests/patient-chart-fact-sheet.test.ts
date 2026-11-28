import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  FactSheetPanel,
  groupFactsByDomain,
  resolveFactDomain,
} from "../src/components/ui/FactSheetPanel";
import { formatChartDemographics } from "../src/components/ui/PatientChartModal";
import type { FactItem } from "../src/types/patient";

function makeFact(overrides: Partial<FactItem> & { id: string }): FactItem {
  return {
    category: "hpi",
    label: `Label for ${overrides.id}`,
    detail: `Quote for ${overrides.id}`,
    isCritical: false,
    points: 5,
    disclosure: { condition: "when_asked" },
    ...overrides,
  };
}

describe("formatChartDemographics", () => {
  it("deduplicates matching age and sex", () => {
    assert.equal(
      formatChartDemographics("30y · Female", "30y · female"),
      "30y · Female"
    );
  });

  it("preserves caregiver info while stripping duplicate age and sex", () => {
    assert.equal(
      formatChartDemographics(
        "7y · Male",
        "7y · male · via Sarah Johnson (parent)"
      ),
      "7y · Male · via Sarah Johnson (parent)"
    );
  });

  it("preserves occupation from static presets", () => {
    assert.equal(
      formatChartDemographics("49 yrs · Male", "49y · Long-haul truck driver"),
      "49 yrs · Male · Long-haul truck driver"
    );
  });
});

describe("groupFactsByDomain", () => {
  it("maps all clinical categories and tags into the 6 domains without dropping any fact", () => {
    const facts: FactItem[] = [
      makeFact({ id: "f1", category: "chief_complaint" }),
      makeFact({ id: "f2", category: "hpi", tags: ["onset"] }),
      makeFact({ id: "f3", category: "red_flag" }),
      makeFact({ id: "f4", category: "hpi", tags: ["associated_symptom"] }),
      makeFact({ id: "f5", category: "review_of_systems" }),
      makeFact({ id: "f6", category: "pmh", tags: ["surgical_history"] }),
      makeFact({ id: "f7", category: "medications" }),
      makeFact({ id: "f8", category: "allergies" }),
      makeFact({ id: "f9", category: "family_history" }),
      makeFact({ id: "f10", category: "social_history", tags: ["lifestyle"] }),
    ];

    const grouped = groupFactsByDomain(facts);
    assert.equal(grouped.length, 6);
    assert.deepEqual(
      grouped.map((g) => [g.domain.id, g.facts.map((f) => f.id)]),
      [
        ["hpi", ["f1", "f2"]],
        ["red_flags", ["f3", "f4", "f5"]],
        ["pmh", ["f6"]],
        ["meds_allergies", ["f7", "f8"]],
        ["family", ["f9"]],
        ["social", ["f10"]],
      ]
    );
  });

  it("falls back to hpi for unknown tags", () => {
    const unknownFact = makeFact({
      id: "u1",
      category: "hpi",
      tags: ["custom_unknown_tag"],
    });
    assert.equal(resolveFactDomain(unknownFact), "hpi");
  });
});

describe("FactSheetPanel Fog of War", () => {
  const sampleFacts: FactItem[] = [
    makeFact({
      id: "revealed-1",
      category: "hpi",
      label: "Substernal pressure for 2 hours",
      detail: "It feels like a heavy weight sitting on my chest.",
    }),
    makeFact({
      id: "secret-1",
      category: "red_flag",
      isCritical: true,
      label: "No chest pain reported",
      detail: "No, my chest does not hurt at all.",
    }),
  ];

  it("never renders unrevealed fact label or detail in live mode", () => {
    const html = renderToStaticMarkup(
      createElement(FactSheetPanel, {
        facts: sampleFacts,
        revealedFactIds: ["revealed-1"],
      })
    );

    assert.match(html, /1\/2 discovered/);
    assert.match(html, /Substernal pressure for 2 hours/);
    assert.match(html, /It feels like a heavy weight sitting on my chest\./);
    assert.doesNotMatch(html, /No chest pain reported/);
    assert.doesNotMatch(html, /No, my chest does not hurt at all\./);
    assert.match(html, /Undiscovered history item — explore via anamnesis/);
    assert.match(html, /Red Flag/);
  });

  it("reveals all facts when revealAll is true", () => {
    const html = renderToStaticMarkup(
      createElement(FactSheetPanel, {
        facts: sampleFacts,
        revealedFactIds: ["revealed-1"],
        revealAll: true,
      })
    );

    assert.match(html, /No chest pain reported/);
    assert.match(html, /No, my chest does not hurt at all\./);
    assert.match(html, /Missed/);
  });
});
