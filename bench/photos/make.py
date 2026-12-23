"""Makes the test photos: photographs the made-up pages at known angles, as a phone would.

    python3 make.py <folder>    writes <photo>.jpg and <photo>.pdf (the same photo on a PDF page) for each photo below, and cases.json

cases.json has each photo's questions, the right drawings, and "misread" drawings: the same graphs with every value read
straight across and straight down the photo instead of along the printed grid lines. That is the mistake to catch.
"""
import json
import os
import sys

import cv2
import numpy as np
from PIL import Image

import pages
import sim

here = os.path.dirname(os.path.abspath(__file__))
FRAMES = json.load(open(f'{here}/pages/frames.json'))
# How the photo was taken: camera angles in degrees, how much of the width the page fills, curl of the page (of its width).
PHOTOS = {
    'spring-tilted': dict(page='spring', pitch=7, yaw=-4, roll=2.2, fill=.86, seed=1),
    'tank-tilted': dict(page='tank', pitch=-6, yaw=5, roll=3.6, fill=.84, seed=12),
    'cooling-tilted': dict(page='cooling', pitch=8, yaw=-5, roll=-2.4, fill=.88, seed=23),
    'cooling-curled': dict(page='cooling', pitch=4, yaw=3, roll=2.4, fill=.86, curl=.07, seed=21),
    'spring-curled': dict(page='spring', pitch=5, yaw=-3, roll=1.2, fill=.9, curl=.08, seed=42),
    'tank-steep': dict(page='tank', pitch=15, yaw=-10, roll=-4, fill=.8, seed=31),
    'spring-straight': dict(page='spring', fill=.9, seed=5),
}


def axes(name):
    """(x range, y range) of a figure, read off the ranges it is drawn with."""
    return {'spring 1': ((0, 1.05), (0, 1)), 'tank A': ((0, 12), (0, 200)), 'tank B': ((0, 12), (0, 80)), 'cooling 1': ((0, 30), (20, 100)), 'cooling 2': ((0, 3), (0, 10))}[name]


def misread(name, cam):
    """The figure's values as read straight across to the left axis and straight down to the bottom axis of the photo."""
    left, top, right, bottom = FRAMES[name]
    (x0, x1), (y0, y1) = axes(name)
    spot = lambda x, y: sim.to_photo(cam, np.c_[(left + (np.asarray(x) - x0) / (x1 - x0) * (right - left)) / 816 - .5, ((bottom - (np.asarray(y) - y0) / (y1 - y0) * (bottom - top)) - 528) / 816])
    reach = np.linspace(-.6, 1.6, 2201)
    up, along = y0 + reach * (y1 - y0), x0 + reach * (x1 - x0)
    axis_y, axis_x = spot(np.full(len(up), x0), up)[:, 1], spot(along, np.full(len(along), y0))[:, 0]
    out = []
    for x, y in pages.FIGURES[name][1]:
        px, py = spot([x], [y])[0]
        out.append((float(along[np.argmin(np.abs(axis_x - px))]), float(up[np.argmin(np.abs(axis_y - py))])))
    return out


def main(folder):
    os.makedirs(folder, exist_ok=True)
    cases = {}
    for photo, how in PHOTOS.items():
        how = dict(how)
        name = how.pop('page')
        picture, cam = sim.photo_of(cv2.imread(f'{here}/pages/{name}.png'), light=.3, blur=.9, noise=4, **how)
        cv2.imwrite(f'{folder}/{photo}.jpg', picture, [cv2.IMWRITE_JPEG_QUALITY, 90])
        Image.open(f'{folder}/{photo}.jpg').save(f'{folder}/{photo}.pdf', resolution=180)
        figures = sorted({f for q in pages.questions(name) for f in q['figures']})
        wrong = {f: misread(f, cam) for f in figures}
        draw = lambda f, data: pages.FIGURES[f][0](data)
        cases[photo] = dict(page=name, section=pages.PAGES[name][1], questions=pages.questions(name), right={f: draw(f, pages.FIGURES[f][1]) for f in figures},
                            misread={f: draw(f, [(t[0], w[1]) for t, w in zip(pages.FIGURES[f][1], wrong[f])]) for f in figures}, values={f: [(t[0], round(t[1], 3), round(w[0], 3), round(w[1], 3)) for t, w in zip(pages.FIGURES[f][1], wrong[f])] for f in figures})
    json.dump(cases, open(f'{folder}/cases.json', 'w'), indent=1)
    return cases


if __name__ == '__main__':
    for photo, case in main(sys.argv[1]).items():
        print(photo)
        for f, rows in case['values'].items():
            t = rows[-1] if f != 'cooling 1' else rows[5]
            print(f'  {f}: at x = {t[0]}: really {t[1]}, straight across {t[3]} (straight down x = {t[2]})')
