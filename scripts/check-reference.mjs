import assert from "node:assert/strict";
import fs from "node:fs";
import {commands,build} from "../web/src/commands.mjs";
const vectors=JSON.parse(fs.readFileSync(process.argv[2],"utf8"));
assert.deepEqual(commands.map(c=>c.name).sort(),[...new Set(vectors.map(v=>v.name))].sort());
for(const v of vectors){
  const c=build(v.name,v.args,v.model);
  assert.equal(Buffer.from(c.packet).toString("hex"),v.hex,v.name+" "+JSON.stringify(v.args));
  assert.equal(c.query,v.query,v.name+" query flag");
}
console.log("Matched "+vectors.length+" vectors for "+commands.length+" commands.");
