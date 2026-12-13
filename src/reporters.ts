import { mkdir, writeFile } from "node:fs/promises";
import { dirname, basename, extname, join } from "node:path";
import { defaultEvaluatorReporters } from "./reporters/builtins.js";
import type { EvaluatorReporter } from "./reporters/types.js";
export * from "./reporters/types.js";
export * from "./reporters/builtins.js";
export { classificationReporter } from "./reporters/classification.js";

function summariesFor(
  report: RunReport,
  reporters: readonly EvaluatorReporter[],
) {
  const summaries: Record<string, unknown> = Object.create(null);
  for (const reporter of reporters) {
    if (Object.hasOwn(summaries, reporter.id))
      throw new Error(`Duplicate reporter: ${reporter.id}`);
    summaries[reporter.id] = reporter.summarize(report);
  }
  return summaries;
}
import type { RunReport } from "./types.js";
export function jsonReport(
  report: RunReport,
  reporters: readonly EvaluatorReporter[] = defaultEvaluatorReporters,
): string {
  const summaries = summariesFor(report, reporters);
  return JSON.stringify(
    { ...report, classification: summaries.classification, summaries },
    null,
    2,
  );
}
export {
  consoleReport,
  consoleProgress,
  type ConsoleReportOptions,
} from "./reporters/console.js";
const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
export function htmlReport(
  report: RunReport,
  title = "Parafin evaluation",
  reporters: readonly EvaluatorReporter[] = defaultEvaluatorReporters,
): string {
  const summaries = summariesFor(report, reporters);
  const sections = reporters
    .map((reporter) => reporter.html(summaries[reporter.id]))
    .join("\n");
  const data = JSON.stringify({ report, summaries })
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)}</title>
<style>*{box-sizing:border-box}body{font:15px/1.6 system-ui;margin:0;background:#f4f6fa;color:#142338}main{max-width:1150px;margin:auto;padding:36px 24px}header{border-bottom:1px solid #dbe2eb;margin-bottom:28px}h1{font-size:34px;letter-spacing:-1px;margin:5px 0}h2{font-size:21px}small{color:#596a80}.brand{color:#315ee7;font-weight:750;letter-spacing:3px}section,details{background:white;border:1px solid #dbe2eb;border-radius:12px;padding:20px;margin:16px 0;overflow:auto}table{border-collapse:collapse;width:100%;margin:18px 0}th,td{border:1px solid #dbe2eb;padding:12px;text-align:center}button,input,select{font:inherit;border:1px solid #bac7da;border-radius:6px;padding:7px 12px;background:white}button{cursor:pointer}button:hover{outline:2px solid #315ee7}td button{width:100%;min-height:48px;border:0;font-weight:700}summary{cursor:pointer;font-weight:650}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f5f7fb;padding:14px;border-radius:6px}.error{color:#b42335}.toolbar{display:flex;flex-wrap:wrap;gap:12px;align-items:center}.badge{border-radius:20px;background:#e8edf6;padding:6px 12px}.passed{color:#116444}.failed,.error{color:#b42335}#case-list{margin-top:20px}a{color:#315ee7}</style>
<main><header><div class="brand">PARAFIN / EVALUATION REPORT</div><h1>${escape(title)}</h1><p id="summary"></p><small id="date"></small></header><div id="errors"></div><div id="matrices"></div>${sections}<h2>Test cases</h2><div class="toolbar"><input id="search" aria-label="Search test cases" placeholder="Search cases"><select id="status" aria-label="Filter status"><option value="">All outcomes</option><option>passed</option><option>failed</option><option>error</option><option>skipped</option><option>todo</option></select><button id="reset">Clear filters</button><span id="filter"></span></div><div id="case-list"></div></main>
<script type="application/json" id="data">${data}</script><script>
const {report,summaries}=JSON.parse(document.getElementById('data').textContent);
const el=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);return e;};
const pct=n=>n===null?'N/A':(n*100).toFixed(1)+'%';
let selected=null;
document.getElementById('summary').textContent=report.cases.length+' attempts · '+report.cases.filter(c=>c.status==='passed').length+' passed · '+report.cases.filter(c=>c.status==='failed').length+' failed · '+report.cases.filter(c=>c.status==='error').length+' execution errors · '+Math.round(report.durationMs)+'ms';
document.getElementById('date').textContent=report.startedAt;
for(const error of report.errors){const p=el('p',error);p.className='error';document.getElementById('errors').append(p);}
${reporters.map((reporter) => reporter.script ?? "").join("\n")}
function renderCases(){const list=document.getElementById('case-list');list.replaceChildren();const query=document.getElementById('search').value.toLowerCase(),status=document.getElementById('status').value;const cases=report.cases.filter(c=>(!selected||selected.has(c.id))&&(!status||status===c.status)&&c.name.toLowerCase().includes(query));if(!cases.length)list.append(el('p','No cases match these filters.'));for(const c of cases){const detail=el('details');const summary=el('summary',c.status.toUpperCase()+' · '+c.name+' · attempt '+c.attempt);summary.className=c.status;detail.append(summary,el('small',Math.round(c.durationMs)+'ms'+(c.file?' · '+c.file:'')));if(c.error)detail.append(el('pre',c.error));for(const evaluation of c.evaluations){detail.append(el('h3',evaluation.name+' · '+evaluation.status),el('pre',JSON.stringify(evaluation.result??{error:evaluation.error},null,2)));}list.append(detail);}}
document.getElementById('search').oninput=renderCases;document.getElementById('status').onchange=renderCases;document.getElementById('reset').onclick=()=>{selected=null;document.getElementById('search').value='';document.getElementById('status').value='';document.getElementById('filter').textContent='';renderCases();};renderCases();
</script></html>`;
}
export async function writeReport(
  path: string,
  content: string,
): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
}

/** Write one focused report per evaluator type used in this run. */
export async function writeEvaluatorReports(
  output: string,
  report: RunReport,
  reporters: readonly EvaluatorReporter[] = defaultEvaluatorReporters,
): Promise<Array<{ id: string; path: string }>> {
  const directory = join(
    dirname(output),
    `${basename(output, extname(output))}-evaluators`,
  );
  const links: Array<{ id: string; path: string }> = [];
  for (const reporter of reporters) {
    const cases = report.cases
      .map((item) => ({
        ...item,
        evaluations: item.evaluations.filter((e) => e.reporter === reporter.id),
      }))
      .filter((item) => item.evaluations.length > 0);
    if (!cases.length) continue;
    const path = join(
      directory,
      `evaluator-${encodeURIComponent(reporter.id)}.html`,
    );
    await writeReport(
      path,
      htmlReport(
        { ...report, cases },
        `Parafin · ${reporter.id} (original case outcomes)`,
        [reporter],
      ),
    );
    links.push({ id: reporter.id, path });
  }
  return links;
}

export {
  createProgressDisplay,
  type ProgressDisplayOptions,
} from "./reporters/progress.js";

export { serveReports } from "./reporters/server.js";
