import { awaitStableState, tplTest } from "@platforma-sdk/test";
import { deepStrictEqual } from "node:assert";
import { resolve } from "node:path";

tplTest.skipIf(!process.env.PL_ADDRESS)(
  "enrichment retries double both input-based and comparison-based requests",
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
    const GiB = 2 ** 30;
    const wide = GiB + 400000 * 276 * 192;
    deepStrictEqual(attempts, {
      ordinary: [73, 146, 292].map((gib) => gib * GiB),
      wide: [wide, 2 * wide, 4 * wide],
    });
  },
);
