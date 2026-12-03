#!/usr/bin/env bash
# Führt alle Notebooks der Reihe nach aus (Ausgaben werden in den .ipynb gespeichert) und erzeugt die HTML-Exporte.
# Aufruf:  bash run_all.sh        (Internet nötig für Notebook 01; sonst vorher data/ecb_yc_monthly.csv mitbringen)
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p html
for nb in 01_ezb_daten 02_ns_svensson 03_pca 04_prognoseturnier 05_stress_eve_nii 06_csrbb 07_uebungen; do
  echo "== $nb"
  jupyter nbconvert --to notebook --execute --inplace "$nb.ipynb" --ExecutePreprocessor.timeout=900
  jupyter nbconvert --to html "$nb.ipynb" --output-dir html
done
echo "Fertig. HTML in notebooks/html/"
