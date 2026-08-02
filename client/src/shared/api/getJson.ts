import axios from "axios";

/* Every request the client makes, and the reason one rule is binding rather
   than stylistic:

     Requests are handed a pre-built `URLSearchParams`. Never an object with
     array values.

   axios's default serializer turns `{ hobbies: ['chess'] }` into
   `hobbies[]=chess`, and the API rejects unknown keys outright — so the
   bracketed key is a hard 400, not a degraded result. A `URLSearchParams`
   instance bypasses the serializer entirely, and the `params` below is *typed*
   as one, so an object handed to any call site is a type error rather than a
   runtime 400.

   That guard is the whole reason this is `shared/` rather than whichever
   feature reached for axios first: both features fetch through it, so neither
   can acquire its own way to the API and its own way to get this wrong.

   axios itself is kept for its non-2xx throw and its automatic JSON. */

/** `/api` in every environment — one origin in the image, the Vite proxy in dev. */
const api = axios.create({ baseURL: "/api" });

export const getJson = async <T>(
  path: string,
  params: URLSearchParams,
  signal?: AbortSignal,
): Promise<T> => {
  const { data } = await api.get<T>(path, { params, signal });

  return data;
};
