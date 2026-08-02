import { describe, expect, it } from "vitest";
import { buildUserFilterParams } from "./buildUserFilterParams";

/* Client seam 4: the query-string builders, as pure functions — no network, no
   mock call arguments. They earn their own tests because this is the one place
   the client can break the API contract without a type error catching it. The
   server rejects unknown keys outright, so `hobbies[]=chess` — what axios's
   default array serializer produces from an object with array values — is a
   hard 400 rather than a degraded result. Handing axios a pre-built
   `URLSearchParams` bypasses that serializer entirely, and these tests pin the
   string it produces.

   This half covers the base every endpoint composes from. The list endpoint's
   own params, and the composition rule that keeps them out of a facets request,
   are tested beside their builder in `feature/user/api/`. */

const noSelection = { hobbies: [], nationalities: [] };

describe("user filter params", () => {
  it("emits one repeated key per selected hobby, never a bracketed key", () => {
    const params = buildUserFilterParams({
      ...noSelection,
      hobbies: ["chess", "judo"],
    });

    expect(params.getAll("hobbies")).toEqual(["chess", "judo"]);
    expect(params.toString()).toBe("hobbies=chess&hobbies=judo");
    /* The regression this file exists for: `hobbies[]` percent-encodes to
       `hobbies%5B%5D`, which the server's strict schema rejects by name. */
    expect(params.toString()).not.toContain("%5B%5D");
  });

  it("emits one repeated key per selected nationality", () => {
    const params = buildUserFilterParams({
      ...noSelection,
      nationalities: ["Germany", "Türkiye"],
    });

    expect(params.getAll("nationalities")).toEqual(["Germany", "Türkiye"]);
  });

  it("carries a value containing a comma through intact", () => {
    /* Why repeated keys rather than a comma-joined value: nationality display
       names genuinely contain commas, and joining would split one selection
       into two that match nothing. */
    const params = buildUserFilterParams({
      ...noSelection,
      nationalities: ["Korea, Republic of", "Germany"],
    });

    expect(new URLSearchParams(params.toString()).getAll("nationalities")).toEqual([
      "Korea, Republic of",
      "Germany",
    ]);
  });

  it("carries values containing spaces through intact", () => {
    const params = buildUserFilterParams({
      ...noSelection,
      q: "van der Berg",
      hobbies: ["board games"],
    });

    const decoded = new URLSearchParams(params.toString());

    expect(decoded.get("q")).toBe("van der Berg");
    expect(decoded.getAll("hobbies")).toEqual(["board games"]);
  });

  it("omits search text the viewer has cleared", () => {
    expect(buildUserFilterParams(noSelection).has("q")).toBe(false);
    expect(buildUserFilterParams({ ...noSelection, q: "   " }).has("q")).toBe(false);
  });

  it("omits a dimension with nothing selected", () => {
    expect(buildUserFilterParams(noSelection).toString()).toBe("");
  });
});
