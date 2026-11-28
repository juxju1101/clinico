import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  FactSheetPanel,
  groupFactsByDomain,
  resolveFactDomain,
} from "../src/components/ui/FactSheetPanel";
import {
  PatientChartModal,
  formatChartDemographics,
} from "../src/components/ui/PatientChartModal";
import { ROLE_PATIENTS } from "../src/lib/clinical-presets";
import { resolveIcd10Diagnosis } from "../src/lib/icd10";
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

describe("resolveIcd10Diagnosis", () => {
  it("resolves clinical diagnoses to ICD-10-CM codes and canonical English Wikipedia URLs", () => {
    const cases: Array<[string, string, string]> = [
      [
        "Primary hypertension (diagnosed 2020)",
        "I10",
        "https://en.wikipedia.org/wiki/Hypertension",
      ],
      [
        "Hyperlipidemia (last lab panel >2 yrs ago)",
        "E78.5",
        "https://en.wikipedia.org/wiki/Hyperlipidemia",
      ],
      [
        "Type 2 diabetes mellitus",
        "E11.9",
        "https://en.wikipedia.org/wiki/Type_2_diabetes",
      ],
      ["Asthma", "J45.909", "https://en.wikipedia.org/wiki/Asthma"],
      [
        "Major depressive disorder",
        "F32.9",
        "https://en.wikipedia.org/wiki/Major_depressive_disorder",
      ],
      [
        "Atrial fibrillation",
        "I48.91",
        "https://en.wikipedia.org/wiki/Atrial_fibrillation",
      ],
      [
        "Benign prostatic hyperplasia",
        "N40.0",
        "https://en.wikipedia.org/wiki/Benign_prostatic_hyperplasia",
      ],
      [
        "Mild lumbar strain (2021), resolved conservatively",
        "S39.012A",
        "https://en.wikipedia.org/wiki/Low_back_pain",
      ],
      [
        "Mild viral upper respiratory infection 1 week ago",
        "J06.9",
        "https://en.wikipedia.org/wiki/Upper_respiratory_tract_infection",
      ],
      [
        "Borderline elevated BMI noted at occupational physical (2023)",
        "E66.3",
        "https://en.wikipedia.org/wiki/Overweight",
      ],
      [
        "Polycystic ovary syndrome",
        "E28.2",
        "https://en.wikipedia.org/wiki/Polycystic_ovary_syndrome",
      ],
      [
        "Endometriosis",
        "N80.9",
        "https://en.wikipedia.org/wiki/Endometriosis",
      ],
      [
        "Iron deficiency anemia",
        "D50.9",
        "https://en.wikipedia.org/wiki/Iron-deficiency_anemia",
      ],
      [
        "Irritable bowel syndrome",
        "K58.9",
        "https://en.wikipedia.org/wiki/Irritable_bowel_syndrome",
      ],
      [
        "Generalized anxiety disorder",
        "F41.1",
        "https://en.wikipedia.org/wiki/Generalized_anxiety_disorder",
      ],
      [
        "Hashimoto's thyroiditis",
        "E06.3",
        "https://en.wikipedia.org/wiki/Hashimoto's_thyroiditis",
      ],
    ];

    for (const [entry, expectedCode, expectedUrl] of cases) {
      const resolved = resolveIcd10Diagnosis(entry);
      assert.ok(resolved, `Expected resolution for "${entry}"`);
      assert.equal(resolved.code, expectedCode);
      assert.equal(resolved.wikipediaUrl, expectedUrl);
    }
  });

  it("returns null for non-diagnosis administrative and negative notes", () => {
    const nonDiagnoses = [
      "No prior hospitalizations documented",
      "None documented",
      "No known drug allergies (NKDA)",
      "Immunizations up to date",
      "Recent normal CBC & thyroid panel via GP (last month)",
      "Sedentary desk-based occupation (>9 hrs/day)",
      "No prior psychiatric inpatient history",
      "Gather during clinical interview",
      "",
    ];

    for (const entry of nonDiagnoses) {
      assert.equal(
        resolveIcd10Diagnosis(entry),
        null,
        `Expected null for non-diagnosis "${entry}"`
      );
    }
  });
});

describe("PatientChartModal layout and ICD-10 integration", () => {
  it("places Past Medical History at the top before Vitals/Medications/Allergies and separates On-File vs Interrogation Findings", () => {
    const html = renderToStaticMarkup(
      createElement(PatientChartModal, {
        open: true,
        onClose: () => {},
        profile: ROLE_PATIENTS["emergency-physician"],
        difficulty: 6,
        facts: [
          makeFact({
            id: "anamnesis-1",
            category: "hpi",
            label: "Chest pressure radiating to left arm",
            detail: "It started spreading into my left shoulder.",
          }),
          makeFact({
            id: "anamnesis-2",
            category: "red_flag",
            isCritical: true,
            label: "Diaphoresis at rest",
            detail: "I broke out in a cold sweat.",
          }),
        ],
        revealedFactIds: ["anamnesis-1"],
        mode: "live",
      })
    );

    const onFileIdx = html.indexOf("01 // On-File Medical History");
    const pmhIdx = html.indexOf("Past Medical History");
    const vitalsIdx = html.indexOf("Vital signs");
    const medsIdx = html.indexOf("Medications on File");
    const allergiesIdx = html.indexOf("Allergies");
    const interrogationIdx = html.indexOf("02 // Interrogation Findings");

    assert.ok(onFileIdx !== -1);
    assert.ok(pmhIdx > onFileIdx);
    assert.ok(pmhIdx < vitalsIdx, "PMH must appear above Vitals");
    assert.ok(vitalsIdx < medsIdx);
    assert.ok(medsIdx < allergiesIdx);
    assert.ok(
      interrogationIdx > allergiesIdx,
      "Interrogation Findings must appear after On-File Medical History"
    );

    // ICD-10 pills and Wikipedia links rendered for diagnoses
    assert.match(html, />I10</);
    assert.match(html, />E78\.5</);
    assert.match(
      html,
      /href="https:\/\/en\.wikipedia\.org\/wiki\/Hypertension"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/
    );
    assert.match(
      html,
      /href="https:\/\/en\.wikipedia\.org\/wiki\/Hyperlipidemia"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/
    );

    // Fog of War & collapsed domain toggles preserved in Interrogation Findings
    assert.match(html, /1\/2 discovered/);
    assert.match(html, /History of Present Illness \(HPI\)/);
    assert.match(html, /Red Flags &amp; Associated Symptoms/);
    assert.match(html, /aria-expanded="false"/);
    assert.doesNotMatch(html, /Chest pressure radiating to left arm/);
    assert.doesNotMatch(html, /Diaphoresis at rest/);
  });

  it("renders non-diagnosis PMH notes without ICD-10 or Wiki links and handles empty lists cleanly", () => {
    const profile = {
      ...ROLE_PATIENTS["psychiatrist"],
      chart: {
        ...ROLE_PATIENTS["psychiatrist"].chart,
        priorHistory: ["No prior psychiatric inpatient history"],
        medicationsOnFile: [],
      },
    };

    const html = renderToStaticMarkup(
      createElement(PatientChartModal, {
        open: true,
        onClose: () => {},
        profile,
      })
    );

    assert.match(html, /No prior psychiatric inpatient history/);
    assert.doesNotMatch(html, /en\.wikipedia\.org/);
    assert.match(html, /None on file/);
  });
});
