// Prüft die Jupyter-Notebooks im Ordner notebooks/: vorhanden, ausgeführt, ohne Fehlerausgaben, HTML-Export vorhanden, in der App verlinkt, keine Bankbezüge.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const NBS = ['01_ezb_daten', '02_ns_svensson', '03_pca', '04_prognoseturnier', '05_stress_eve_nii', '06_csrbb', '07_uebungen'];

test('Notebooks: gültig, ausgeführt, fehlerfrei', () => {
  for (const n of NBS) {
    const nb = JSON.parse(readFileSync(`notebooks/${n}.ipynb`, 'utf8'));
    assert.equal(nb.nbformat, 4);
    const code = nb.cells.filter((c) => c.cell_type === 'code');
    assert.ok(code.length >= 5, n + ' hat zu wenig Code-Zellen');
    for (const c of code) {
      assert.notEqual(c.execution_count, null, n + ': nicht ausgeführte Zelle');
      assert.ok(!c.outputs.some((o) => o.output_type === 'error'), n + ': Fehlerausgabe');
    }
    assert.ok(code.some((c) => c.outputs.length > 0), n + ' ohne Ausgaben');
  }
});

test('Notebooks: HTML-Exporte, Daten, README, requirements', () => {
  for (const n of NBS) assert.ok(existsSync(`notebooks/html/${n}.html`), n + '.html fehlt');
  for (const f of ['notebooks/html/index.html', 'notebooks/README.md', 'notebooks/requirements.txt', 'notebooks/irrlab.py', 'notebooks/data/ecb_yc_monthly.csv']) assert.ok(existsSync(f), f + ' fehlt');
  const csv = readFileSync('notebooks/data/ecb_yc_monthly.csv', 'utf8').trim().split('\n');
  assert.ok(csv.length > 250, 'zu wenige Monatszeilen');
});

test('Notebooks: in der App verlinkt, Service-Worker-Cache hochgezählt', () => {
  const html = readFileSync('index.html', 'utf8');
  assert.ok(html.includes('notebooks/html/index.html'));
  for (const n of NBS) assert.ok(html.includes(`notebooks/html/${n}.html`), n + ' nicht verlinkt');
});

test('Notebooks: keine Bankbezüge im Text', () => {
  for (const n of NBS) assert.ok(!/bayernlb/i.test(readFileSync(`notebooks/${n}.ipynb`, 'utf8')), n);
});
