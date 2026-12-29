// Interview, sales and everyday calls: each gets its own instructions and report words.
const test = require('node:test'); const assert = require('node:assert'); const { systemBlocks, reportRules, REPORT_RULES } = require('../src/main/claude');
const { autoTitle } = require('../src/main/callnotes'); const sys = (mode) => systemBlocks({ mode, factSheet: 'I sell water filters.' })[0].text;
test('the AI is told what kind of call it is', () => {
  assert.match(sys('interview-practice'), /job or internship interview/); assert.doesNotMatch(sys('interview-practice'), /sales or customer call/);
  assert.match(sys('sales'), /THEM is the customer/); assert.match(sys('sales'), /Never promise a price/);
  assert.match(sys('everyday'), /everyday call/); assert.doesNotMatch(sys('everyday'), /THEM is the (customer|interviewer)/);
});
test('reports for sales and everyday calls never talk about an interviewer', () => {
  assert.equal(reportRules('interview-practice'), REPORT_RULES);
  for (const m of ['sales', 'everyday']) { const r = reportRules(m); assert.doesNotMatch(r, /interviewer|internship|teamwork/); assert.match(r, /Summary, Questions they asked/); assert.match(r, /Follow-up email draft/); assert.match(r, /who does what/); }
  assert.match(reportRules('sales'), /Prices and promises you said/); assert.match(reportRules('everyday'), /What was decided/);
  assert.equal(autoTitle({ mode: 'sales' }), 'Sales call'); assert.equal(autoTitle({ mode: 'everyday' }), 'Call');
});
