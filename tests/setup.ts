/** No test may depend on a database being up. One that asks anyway fails and says so. */
globalThis.fetch = async (input) => {
  throw new Error(`A test asked the network for ${String(input instanceof Request ? input.url : input)}`);
};
