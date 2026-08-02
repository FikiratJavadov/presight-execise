import type { FacetsResponse } from "@presight/shared";
import {
  buildUserFilterParams,
  type UserFilter,
} from "../../../shared/api/buildUserFilterParams";
import { getJson } from "../../../shared/api/getJson";

/* What the result set is made of, plus its size. Takes a `UserFilter` and hands
   it to the shared builder, which is what keeps the endpoint split honest from
   this side: the facets route parses the filter params strictly, so a `sort`
   reaching it would be a 400 naming the key — and the only builder in scope
   here cannot emit one, because the one that can lives in a sibling this
   feature may not import. */
export const fetchFacets = (filter: UserFilter, signal?: AbortSignal): Promise<FacetsResponse> =>
  getJson<FacetsResponse>("/facets", buildUserFilterParams(filter), signal);
