/* The filter half of every query string, built in one place because both
   endpoints take it and neither may own it: the list adds sort, dir, limit and
   a cursor in `feature/user/api/`, the facets request adds nothing at all.

   Each endpoint composes from this base rather than sharing one builder with a
   flag, which is what keeps the split honest. The facets route parses the
   filter params *strictly*, so a `sort` that leaked into a facets request would
   be a loud 400 naming the key — and the builder a feature can reach is
   structurally unable to emit one. */

/** The whole predicate: search text plus one selection per dimension. */
export type UserFilter = {
  /** The search box's text. Absent or blank is the whole directory. */
  q?: string;
  /** ALL-of — a user must have every value, so selecting more narrows. */
  hobbies: string[];
  /** ANY-of — a user must have one of the values, so selecting more widens. */
  nationalities: string[];
};

/* Repeated keys rather than comma-joined values, because nationality display
   names contain commas ("Korea, Republic of") and hobbies are free text — a
   joined value would split one selection into two that match nothing, and only
   for some data. */
const appendSelection = (
  params: URLSearchParams,
  key: string,
  selection: string[],
): void => {
  for (const value of selection) {
    params.append(key, value);
  }
};

/** The params shared by every filtered query — and, deliberately, nothing else. */
export const buildUserFilterParams = ({
  q,
  hobbies,
  nationalities,
}: UserFilter): URLSearchParams => {
  const params = new URLSearchParams();

  /* Blank is absent, matching the server: a search box the viewer cleared has
     to return the whole directory rather than filter on the empty string. */
  if (q?.trim()) {
    params.set("q", q);
  }

  appendSelection(params, "hobbies", hobbies);
  appendSelection(params, "nationalities", nationalities);

  return params;
};
