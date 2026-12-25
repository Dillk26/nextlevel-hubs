Write new questions for {{student}}'s study app "{{name}}": {{subject}}. This is what the app has already: its lessons, and the questions from {{student}}'s own papers.

```json
{{plan}}
```
{{notes}}
The tutor asked for this: {{features}}

## What to write

- **"practice"**: {{perUnit}} new questions for each unit, from easy to as hard as the test. Take what the papers ask and change the numbers, the examples and the situation, so that {{student}} has to think again. Mix the kinds. Aim at the traps, and give more room to what {{student}} got wrong.
- **"exam"**: a full practice test like the real one. Follow what "test" says about it: how many questions, which kinds, how much of each unit. If it says nothing, write 25. More than 50 are never needed. Start easy and end with the hardest. No "open" parts here, because the app has to score it.
- **"sorts"**: {{sorts}} short sorting games: 6 to 10 things that {{student}} puts into 2 to 4 groups, for what gets mixed up most in this subject.

A question here has the same form as in "questions" above, without "from", "label" and "missed". The same rules hold:

- Work out each answer step by step in your thinking before you write it down. Answer, hint and steps must agree, and only one choice can be right.
- {{student}} answers with a tap, so use choices for most questions: 4 of them, short, the wrong ones from typical mistakes. "right" counts from 0. No "all of the above", and no choice that names another one: the app mixes them. A choice may begin with an emoji and a space where that helps to see what is meant, but the emoji must not give the answer away.
- The other kinds of parts are `{ "number": "3.50", "unit": "g/mL", "digits": 3 }` ("unit" and "digits" only if they count) and `{ "text": ["iron(III) oxide"] }` (short and easy to type, with every other right way to write it). In "practice" there can also be `{ "open": "a good answer, at most 35 words" }`. If a question has several parts, each has a "label".
- "ask" has at most 35 words, "hint" 14, and each of the 2 to 4 "steps" 14.
- About every third question has a "picture": what a drawing beside it shows, in at most 30 words, with every number in it. Above all where reading it is the question: a graph, a diagram, a map, a model. An artist draws it from your words alone.
- In all texts, `<b>`, `<i>`, `<sub>` and `<sup>` work, and MathML without attributes for real math. No Markdown, no LaTeX.

## Your answer

One JSON object and nothing else:

```
{
  "practice": [{ "unit": 1, "ask": "…", "picture": "…", "parts": [{ "choices": ["…", "…", "…", "…"], "right": 2 }], "hint": "…", "steps": ["…", "…"] }],
  "exam": [{ "unit": 1, "ask": "…", "parts": [ … ], "steps": ["…", "…"] }],
  "sorts": [{ "unit": 1, "title": "at most 5 words", "groups": ["…", "…"], "items": [["🧊 ice melts", 0], ["🔥 wood burns", 1]] }]
}
```
