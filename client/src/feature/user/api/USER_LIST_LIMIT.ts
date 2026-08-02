/* The limit the client sends, which is its own choice inside the API's 1–100 —
   named for the param rather than for a page, because there is no page number
   anywhere in the system.

   Its own module, and not a second export of the builder beside it, because it
   is the one thing here a test never wants faked: the page component's suite
   stubs both fetch functions, and a limit arriving through a mock is a number
   the test has to restate rather than the number the client actually sends. */
export const USER_LIST_LIMIT = 50;
