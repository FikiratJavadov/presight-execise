import type { SortDir, SortField } from "@presight/shared";
import { buildUserFilterParams, type UserFilter } from "../../../shared/api/buildUserFilterParams";

/** The filter, plus the four params only the list endpoint understands. */
export type UserListRequest = UserFilter & {
  sort: SortField;
  dir: SortDir;
  limit: number;
  /** Absent on the first page. Every later page replays what the last one minted. */
  cursor?: string | null;
};

/* Composed from the shared base rather than sharing one builder with a flag.
   The facets endpoint parses the filter params *strictly*, so a `sort` that
   leaked into a facets request would be a loud 400 naming the key — which only
   stays true while the base builder cannot emit one, and it cannot: the sort
   lives here, in the one feature that reads the directory in an order. */
export const buildListUsersParams = ({
  sort,
  dir,
  limit,
  cursor,
  ...filter
}: UserListRequest): URLSearchParams => {
  const params = buildUserFilterParams(filter);

  params.set("sort", sort);
  params.set("dir", dir);
  params.set("limit", String(limit));

  /* Set only when there is one: the server reads an empty `?cursor=` as a
     malformed cursor rather than an absent one, so an unconditional `set`
     would 400 the first page of every query. */
  if (cursor) {
    params.set("cursor", cursor);
  }

  return params;
};
