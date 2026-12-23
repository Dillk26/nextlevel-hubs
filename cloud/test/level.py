"""Checks the photo step (sat-act/tools) with a drawn page: text lines, a graph's grid and a table, photographed at known angles."""
import os
import subprocess
import sys
import tempfile
from pathlib import Path

os.environ.setdefault('OPENBLAS_NUM_THREADS', '1')  # small sums: more threads only slow it down

import cv2
import numpy as np
import pypdfium2 as pdfium
from PIL import Image

TOOLS = Path(__file__).resolve().parents[2] / 'sat-act' / 'tools'
sys.path.insert(0, str(TOOLS))
import straighten  # noqa: E402

page = np.full((1400, 1080, 3), 248, np.uint8)
for i in range(9):
    cv2.putText(page, 'The students hung a block from the spring and measured it.'[i:], (90, 110 + 30 * i), cv2.FONT_HERSHEY_COMPLEX, 0.8, (20, 20, 20), 2, cv2.LINE_AA)
for i in range(11):
    cv2.line(page, (200 + 70 * i, 420), (200 + 70 * i, 820), (30, 30, 30), 2)
    cv2.line(page, (200, 420 + 40 * i), (900, 420 + 40 * i), (30, 30, 30), 2)
cv2.line(page, (200, 800), (900, 470), (0, 0, 0), 4, cv2.LINE_AA)
for i in range(6):
    cv2.rectangle(page, (300, 900 + 60 * i), (780, 960 + 60 * i), (30, 30, 30), 2)
    cv2.putText(page, f'0.{i}0     0.{2 * i}5', (380, 942 + 60 * i), cv2.FONT_HERSHEY_COMPLEX, 0.9, (20, 20, 20), 2, cv2.LINE_AA)
sheet = np.float32([[0, 0], [1080, 0], [1080, 1400], [0, 1400]])
bad = []


def photo(corners):
    m = cv2.getPerspectiveTransform(sheet, np.float32(corners))
    return cv2.warpPerspective(page, m, (1200, 1600), flags=cv2.INTER_AREA, borderValue=(70, 95, 120)), m


def off_level(m, plan):
    """The largest tilt left on the graph and the table, in degrees."""
    worst = 0
    full = plan.matrix @ m
    for x in (200, 550, 900):
        for y in (420, 820, 1200):
            p = np.array([[x - 9, y, 1], [x + 9, y, 1], [x, y - 9, 1], [x, y + 9, 1]]) @ full.T
            p = p[:, :2] / p[:, 2:]
            worst = max(worst, abs(np.degrees(np.arctan2(*(p[1] - p[0])[::-1]))), abs(np.degrees(np.arctan2(*(p[3] - p[2])))))
    return worst


for name, corners in {
    'turned': [[95, 60], [1120, 130], [1030, 1500], [20, 1440]],
    'from below': [[160, 120], [1050, 90], [1165, 1520], [40, 1560]],
    'from the side': [[70, 90], [1080, 190], [1110, 1390], [60, 1530]],
}.items():
    picture, m = photo(corners)
    plan, note = straighten.plan(picture)
    if plan is None or plan.shift is not None or off_level(m, plan) > 0.5:
        bad.append(f'{name}: {note}, {off_level(m, plan) if plan else None}')
    elif plan.apply(picture).shape[0] < 1600:
        bad.append(f'{name}: something was cut off')

with tempfile.TemporaryDirectory() as folder:
    for name, picture in {'straight': photo([[60, 100], [1140, 100], [1140, 1500], [60, 1500]])[0], 'blank': np.full((1600, 1200, 3), 235, np.uint8)}.items():
        plan, note = straighten.plan(picture)
        if plan is not None:
            bad.append(f'{name}: changed ({note})')

    # the whole step, as the builder runs it: a photo, a PDF with that photo as its second page, and a PDF without photos
    def step(source, result):
        done = subprocess.run([sys.executable, TOOLS / 'prep_images.py', f'{folder}/{source}', f'{folder}/{result}'], capture_output=True, text=True)
        return done.returncode, done.stdout + done.stderr, os.path.exists(f'{folder}/{result}')

    tilted = Image.fromarray(photo([[95, 60], [1120, 130], [1030, 1500], [20, 1440]])[0])
    tilted.save(f'{folder}/in.png')
    Image.fromarray(page).save(f'{folder}/in.pdf', save_all=True, append_images=[tilted], resolution=150)
    Image.fromarray(page).save(f'{folder}/scan.pdf', resolution=150)
    code, said, made = step('in.png', 'out.jpg')
    if code or not made or 'levelled a tilt' not in said:
        bad.append(f'photo: {said}')
    code, said, made = step('in.pdf', 'out.pdf')
    if code or not made or said.count('levelled') != 1 or 'page 2: levelled a tilt' not in said or len(pdfium.PdfDocument(f'{folder}/out.pdf')) != 2:
        bad.append(f'PDF with a tilted photo: {said}')
    code, said, made = step('scan.pdf', 'scan-out.pdf')
    if code or made:
        bad.append(f'PDF without one: {said}')

print('\n'.join(bad) or 'levelled')
sys.exit(1 if bad else 0)
