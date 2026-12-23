import { awaitStableState, tplTest } from "@platforma-sdk/test";
import { deepStrictEqual } from "node:assert";
import { resolve } from "node:path";

tplTest.skipIf(!process.env.PL_ADDRESS)(
  "enrichment retries double the calculated RAM for a 2 GiB input",
  async ({ helper }) => {
    const result = await helper.renderTemplate(
      false,
      {
        type: "from-file",
        path: resolve(
          import.meta.dirname,
          "../../workflow/dist/tengo/tpl/test.requests.test.plj.gz",
        ),
      },
      ["attempts"],
      () => ({}),
    );
    const attempts = await awaitStableState(
      result.computeOutput("attempts", (a) => a?.getDataAsJson()),
      30000,
    );
    // 1 GiB + 36 times the input size, distinct from the 32 GiB fallback.
    deepStrictEqual(
      attempts,
      [73, 146, 292].map((gib) => gib * 2 ** 30),
    );
  },
);
