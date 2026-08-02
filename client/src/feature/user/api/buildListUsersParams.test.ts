import { describe, expect, it } from "vitest";
import { buildUserFilterParams } from "../../../shared/api/buildUserFilterParams";
import { buildListUsersParams, type UserListRequest } from "./buildListUsersParams";

/* Client seam 4, the list endpoint's half: the four params only it understands,
   and the composition rule that keeps them out of a facets request. The base
   builder's own behaviour — repeated keys, blank `q`, values carrying commas —
   is pinned beside it in `shared/api/`.

   The composition test belongs here rather than there because it is this
   feature that owns the leak: `shared/` cannot see `UserListRequest`, and
   `facet-filter` is a sibling this file may not reach. */

const noSelection = { hobbies: [], nationalities: [] };

const listRequest: UserListRequest = {
  ...noSelection,
  sort: "last_name",
  dir: "asc",
  limit: 50,
};

describe("list users params", () => {
  it("carries sort, dir and limit alongside the filter", () => {
    const params = buildListUsersParams({
      ...listRequest,
      q: "müller",
      hobbies: ["chess"],
      sort: "age",
      dir: "desc",
      limit: 25,
    });

    expect(params.get("q")).toBe("müller");
    expect(params.getAll("hobbies")).toEqual(["chess"]);
    expect(params.get("sort")).toBe("age");
    expect(params.get("dir")).toBe("desc");
    expect(params.get("limit")).toBe("25");
  });

  it("carries the cursor once a page has minted one", () => {
    const params = buildListUsersParams({ ...listRequest, cursor: "eyJzb3J0IjoiYWdlIn0" });

    expect(params.get("cursor")).toBe("eyJzb3J0IjoiYWdlIn0");
  });

  it("omits the cursor on the first page", () => {
    /* Not `cursor=`: the server reads an empty cursor as a malformed one, not
       as an absent one, so an unconditional `set` would 400 the first page. */
    expect(buildListUsersParams(listRequest).has("cursor")).toBe(false);
    expect(buildListUsersParams({ ...listRequest, cursor: null }).has("cursor")).toBe(false);
  });

  it("still emits repeated keys for selections", () => {
    const params = buildListUsersParams({
      ...listRequest,
      hobbies: ["chess", "judo"],
    });

    expect(params.getAll("hobbies")).toEqual(["chess", "judo"]);
    expect(params.toString()).not.toContain("%5B%5D");
  });

  it("leaks none of the page params into the base builder, even handed a whole list request", () => {
    /* The composition rule, asserted rather than assumed: a `UserListRequest`
       is structurally a filter, so this call type-checks — and the facets
       endpoint parses the filter schema strictly, so a leaked `sort` there
       would be a 400. */
    const deepInAPage: UserListRequest = { ...listRequest, cursor: "abc" };
    const params = buildUserFilterParams(deepInAPage);

    expect([...params.keys()]).toEqual([]);
  });
});
