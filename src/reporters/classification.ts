import { confusionMatrices, type Matrix } from "../metrics.js";
import type { EvaluatorReporter } from "./types.js";

/** Classification owns aggregation and interactive matrix rendering. */
export const classificationReporter: EvaluatorReporter = {
  id: "classification",
  summarize: confusionMatrices,
  html: () => "",
  console(summary) {
    const percentage = (value: number | null) =>
      value === null ? "N/A" : `${(value * 100).toFixed(1)}%`;
    return (summary as Matrix[])
      .map(
        (matrix) => `${matrix.name} · ${matrix.samples} observations
  Accuracy ${percentage(matrix.accuracy)}  ·  Macro F1 ${percentage(matrix.macro.f1)}  ·  Balanced accuracy ${percentage(matrix.balancedAccuracy)}`,
      )
      .join("\n");
  },
  script: `const matrices = summaries.classification;
for(const matrix of matrices){
 const section=el('section');section.append(el('h2',matrix.name));section.append(el('p',matrix.samples+' observations · accuracy '+pct(matrix.accuracy)+' · Rows: actual / Columns: predicted'));
 const mode=el('select');mode.setAttribute('aria-label','Matrix display mode');for(const [v,t] of [['count','Counts'],['row','% of actual class'],['all','% of all observations']]){const o=el('option',t);o.value=v;mode.append(o);}section.append(mode);
 const table=el('table');section.append(table);
 const draw=()=>{table.replaceChildren();const head=el('tr');head.append(el('th','Actual ↓ / Predicted →'));for(const label of matrix.labels)head.append(el('th',label));table.append(head);
 matrix.labels.forEach((actual,i)=>{const row=el('tr');row.append(el('th',actual));matrix.labels.forEach((predicted,j)=>{const count=matrix.counts[i][j];const total=mode.value==='row'?matrix.counts[i].reduce((a,b)=>a+b,0):matrix.samples;const value=mode.value==='count'?String(count):pct(total?count/total:null);const cell=el('td');const button=el('button',value);button.style.background=i===j?'#dff4e8':'#fff0ed';button.setAttribute('aria-label',actual+' actual, '+predicted+' predicted: '+value);button.onclick=()=>{selected=new Set(matrix.cases.filter(c=>c.expected===actual&&c.predicted===predicted).map(c=>c.caseId));document.getElementById('filter').textContent=actual+' → '+predicted;renderCases();document.getElementById('case-list').scrollIntoView({behavior:'smooth'});};cell.append(button);row.append(cell);});table.append(row);});};mode.onchange=draw;draw();
 const metrics=el('table');const header=el('tr');for(const name of ['Class','Precision','Recall','F1','Support'])header.append(el('th',name));metrics.append(header);for(const item of matrix.perClass){const row=el('tr');for(const v of [item.label,pct(item.precision),pct(item.recall),pct(item.f1),item.support])row.append(el('td',v));metrics.append(row);}section.append(metrics);
 const averages=el('table');const ah=el('tr');for(const label of ['Average','Precision','Recall','F1'])ah.append(el('th',label));averages.append(ah);for(const kind of ['macro','micro','weighted']){const row=el('tr');for(const value of [kind,pct(matrix[kind].precision),pct(matrix[kind].recall),pct(matrix[kind].f1)])row.append(el('td',value));averages.append(row);}section.append(averages);
 section.append(el('p','Balanced accuracy: '+pct(matrix.balancedAccuracy)+'. Undefined per-class metrics are excluded from averages.'));
 if(matrix.binary){const b=matrix.binary;section.append(el('h3','Binary outcome · positive: '+matrix.positive));section.append(el('p','TP '+b.tp+' · FP '+b.fp+' · FN '+b.fn+' · TN '+b.tn));section.append(el('p','Sensitivity '+pct(b.recall)+' · Specificity '+pct(b.specificity)+' · False-positive rate '+pct(b.falsePositiveRate)+' · False-negative rate '+pct(b.falseNegativeRate)));}
 document.getElementById('matrices').append(section);
}`,
};
