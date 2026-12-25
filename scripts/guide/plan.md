Plan a study app for {{student}}: {{subject}}. The files above come from {{student}}'s tutor.

Others build the app from your plan, all at the same time: one designs the screens, some make the drawings, one writes new questions. None of them sees the files. So everything in the files that {{student}} needs has to be in the plan.

The pictures called "style example" are pages that students and tutors love: colorful, playful, full of drawings, with few words. Plan something on that level. They were made for other subjects, so take nothing from their content and don't rebuild one of them.

## What you decide

1. **The theme.** It belongs to this subject, feels made for {{student}}, and shows everywhere: in the app's short, catchy name, in the drawings, the icons, and the words on the buttons.
2. **The look.** Two Google Fonts: a friendly one with character for headlines and big numbers, a very readable one for the rest. Every unit has its own lively color, its own icon, and its own place where its drawings happen.
3. **The lessons.** Split every unit into stops. A stop is one idea and one big drawing that {{student}} can play with: a scene, a map, a cutaway, a machine, a timeline, a graph, a before and after. For each idea, find the picture that makes it click, and something in it to change so that the drawing itself shows what follows. Make the stops differ: not one slider after another.

## What comes from the files

- Leave nothing out, also when there are 20 pages or more: every topic is in a stop, every question is in "questions", every vocabulary word is in "words".
- Work out each answer step by step in your thinking before you write it down. Answer, hint and steps must agree. If an answer in the files is wrong, use the right one.
- Graded work shows what {{student}} got wrong. That goes into "fixes", and the question gets "missed".
{{notes}}
The tutor asked for this: {{features}}

## Few words

{{student}} looks and tries things out, and hardly reads. The drawings explain; words only name things. Keep to the lengths below. Talk to {{student}} like a coach: warm, direct, a little funny.

## The plan

Answer with one JSON object and nothing else. This is what goes in it:

```
{
  "name": "the app's name, 2 to 4 words",
  "headline": "the big line on the first screen, at most 9 words. It shows that you have read the files",
  "welcome": "one more sentence below it, at most 22 words",
  "theme": "the theme for the designer, 2 or 3 sentences",
  "style": "how all drawings look, for the artists, 2 or 3 sentences: shapes, outlines, light and shadow, small things that come back",
  "fonts": { "display": "Google font for headlines", "text": "Google font for the rest" },
  "ink": "#…  very dark, for text",
  "page": "#…  very light, behind everything",
  "test": [["icon", "a fact about the real test, at most 7 words"]],      [] if the files don't say
  "fixes": [{ "title": "at most 4 words", "why": "what went wrong, at most 14 words", "unit": 3, "stop": 2 }],      at most 3: from graded work and the tutor's notes; [] if there is nothing
  "units": [{
    "name": "…", "short": "at most 12 letters, for a small button", "icon": "one emoji", "goal": "at most 8 words",
    "place": "where this unit's drawings happen, at most 15 words, such as: a train station at night, with a big clock",
    "colors": { "main": "#…  strong, white text on it is easy to read", "bright": "#…  lively", "soft": "#…  very light tint", "deep": "#…  dark, for text on soft" },
    "stops": [{
      "title": "at most 5 words",
      "idea": "the idea in one sentence, at most 15 words",
      "drawing": "what the drawing shows, with every number and label that has to be right",
      "play": "what {{student}} changes, and what the drawing then shows. With the formula, the range, and the results that matter",
      "challenge": "a small task that is done when the drawing stands a certain way, at most 10 words, such as: Squeeze the gas to 2 L",
      "trick": "a way to remember it, at most 14 words",
      "trap": "the mistake the test is waiting for, at most 14 words"
    }]
  }],
  "readings": [{ "id": "r1", "title": "…", "text": "…" }],      a text that questions are about, word for word; [] if there is none
  "questions": [{
    "from": "where it comes from, such as: Review packet",
    "label": "its number on the page",
    "unit": 1,
    "read": "r1, only if it is about a reading",
    "ask": "the question as it is on the page",
    "table": [["header", "header"], ["…", "…"]],      only if it needs one
    "picture": "what a drawing beside it shows, at most 25 words. If the page has one, all its numbers. Nearly every question gets one. Leave it out where it couldn't help",
    "parts": [ … ],
    "hint": "how to start, at most 14 words, without the answer",
    "steps": ["2 to 4 steps to the answer, each at most 14 words, the important numbers in <b>"],
    "missed": "only for graded work: what {{student}} answered and why that's wrong, at most 14 words"
  }],
  "words": [{ "word": "…", "icon": "an emoji that helps to remember it", "meaning": "at most 12 words, as you would tell a friend", "unit": 1 }],
  "formulas": [{ "name": "…", "formula": "…", "use": "when to use it, at most 9 words", "unit": 4 }]      [] if there are none
}
```

"unit" counts from 1. Make 2 to 4 stops for a unit, up to 6 if there are only one or two units, and 32 at most in the whole app. A question with several parts, such as a), b), c), stays one question. Each of its parts is one of these:

- `{ "choices": ["…", "…", "…", "…"], "right": 0 }`: "right" counts from 0. {{student}} answers with a tap, so use this wherever the page gives choices, and also for whatever is hard to type: equations, expressions, whole sentences. Then make up wrong choices from typical mistakes. True or false is `["True", "False"]`. "Choose all that apply" becomes one part for each choice, with `["Yes", "No"]`.
- `{ "number": "3.50", "unit": "g/mL", "digits": 3 }`: the number as the best answer has it. "unit" only if one is needed, or a list if several are right, the best one first. "digits" are the significant figures, only if they count in this class. For a value that is read from a drawing, `"within": 0.2` says how far off it may be.
- `{ "text": ["iron(III) oxide"] }`: a name, a word or a formula that is short and easy to type, with every other right way to write it. With `"exact": true` capital letters and accents count.
- `{ "open": "a good answer, at most 35 words" }`: for "explain", "draw" and "write". {{student}} compares the own answer with this one.

If a question has more than one part, each part has a "label" too, such as "a)" or "Element X".

In all texts, `<b>`, `<i>`, `<sub>` and `<sup>` work. For real math (fractions, roots, powers of brackets) use MathML without attributes: `<math><mfrac><mn>1</mn><mi>x</mi></mfrac></math>`. Nothing else: no Markdown, no LaTeX.
