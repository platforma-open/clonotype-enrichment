import { ML, awaitStableState, tplTest } from "@platforma-sdk/test";
import { deepStrictEqual } from "node:assert";

const sample = { name: "pl7.app/sampleId", type: "String" };
const key = {
  name: "pl7.app/variantKey",
  type: "String",
  domain: { "pl7.app/alphabet": "nucleotide" },
};
const protein = { ...key, domain: { "pl7.app/alphabet": "aminoacid" } };
const parent = { name: "pl7.app/repertoire/parentId", type: "String" };
const column = (name: string, valueType: string, ...axesSpec: (typeof sample)[]) => ({
  kind: "PColumn",
  name,
  valueType,
  axesSpec,
});
const specs = {
  abundance: column("test/abundance", "Int", sample, key),
  condition: column("test/condition", "String", sample),
  antigen: column("test/antigen", "String", sample),
  subset: column("test/subset", "Int", key),
  first: column("test/first", "String", key),
  second: column("test/second", "String", key),
  mutations: column("test/mutations", "Int", key),
  links: column("test/links", "Int", parent, key),
  mapping: column("test/mapping", "Int", key, protein),
};

tplTest.skipIf(!process.env.PL_ADDRESS)(
  "classic, design and parent CSV exports preserve joins and axis headers",
  { timeout: 360000 },
  async ({ helper, driverKit }) => {
    const result = await helper.renderTemplate(
      false,
      { type: "from-file", path: "../workflow/dist/tengo/tpl/test.export-input.test.plj.gz" },
      ["plain", "filtered", "design", "subset", "mutations", "links", "mapping", "definition"],
      (tx) => {
        const data = (keyLength: number, values: Record<string, number | string>) => {
          const ref = tx.createStruct(
            { name: "PColumnData/Json", version: "1" },
            JSON.stringify({ keyLength, data: values }),
          );
          tx.lockInputs(ref);
          return ref;
        };
        return {
          specs: tx.createValue(ML.Pl.JsonObject, JSON.stringify(specs)),
          abundance: data(2, { '["s1","a"]': 5, '["s1","b"]': 3, '["s2","b"]': 7 }),
          condition: data(1, { '["s1"]': "one", '["s2"]': "two" }),
          antigen: data(1, { '["s1"]': "X" }),
          subset: data(1, { '["b"]': 1 }),
          first: data(1, { '["a"]': "first", '["b"]': "next" }),
          second: data(1, { '["b"]': "last" }),
          mutations: data(1, { '["b"]': 4 }),
          links: data(2, { '["p","b"]': 1 }),
          mapping: data(2, { '["b","aa"]': 1 }),
        };
      },
    );
    const expected = {
      plain: [
        "sampleId,elementId,abundance,condition,antigen",
        "s1,a,5,one,X",
        "s1,b,3,one,X",
        's2,b,7,two,""',
      ],
      filtered: ["sampleId,elementId,abundance,condition,antigen", "s1,b,3,one,X", "s2,b,7,two,"],
      design: ["sampleId,elementId,abundance", "s1,a,5", "s1,b,3", "s2,b,7"],
      subset: ["sampleId,elementId,abundance", "s1,b,3", "s2,b,7"],
      definition: [
        "elementId,clonotypeDefinition_0,clonotypeDefinition_1",
        'a,first,""',
        "b,next,last",
      ],
      mutations: ["elementId,mutationCount", "b,4"],
      links: ["parentId,elementId,link", "p,b,1"],
      mapping: ["elementId,mappedId,link", "b,aa,1"],
    };
    for (const output of Object.keys(expected) as (keyof typeof expected)[]) {
      const handle = await awaitStableState(
        result.computeOutput(output, (acc, ctx) =>
          acc ? driverKit.blobDriver.getOnDemandBlob(acc.persist(), ctx).handle : undefined,
        ),
        300000,
      );
      const csv = (await driverKit.blobDriver.getContent(handle!)).toString().trimEnd();
      deepStrictEqual(csv.split(/\r?\n/), expected[output], output);
    }
  },
);
