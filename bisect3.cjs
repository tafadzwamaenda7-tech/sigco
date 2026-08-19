const ts = require("typescript");
const fs = require("fs");
function parse(source, name, kind){
  const sf = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, kind);
  const ds = sf.parseDiagnostics.filter(d => d.category === ts.DiagnosticCategory.Error);
  if (ds.length === 0){ console.log(name + ": OK"); return;}
  const lc = sf.getLineAndCharacterOfPosition(ds[0].start);
  console.log(name + ": " + ds.length + " errors, first at line " + (lc.line+1) + " col " + (lc.character+1));
}
parse(fs.readFileSync("head-version.tsx","utf8"), "HEAD-VERSION", ts.ScriptKind.TSX);
