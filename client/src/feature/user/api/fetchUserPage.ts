import type { UserListResponse } from "@presight/shared";
import { getJson } from "../../../shared/api/getJson";
import { buildListUsersParams, type UserListRequest } from "./buildListUsersParams";

/** One page of the directory. Throws on any non-2xx, which the query surfaces as an error. */
export const fetchUserPage = (
  request: UserListRequest,
  signal?: AbortSignal,
): Promise<UserListResponse> =>
  getJson<UserListResponse>("/users", buildListUsersParams(request), signal);
