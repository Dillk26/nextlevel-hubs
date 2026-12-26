Build a study app for {{student}}: {{subject}}. The files above come from {{student}}'s tutor. {{student}} will use the app on a phone and on a laptop in the days before the test. Your answer is one HTML file.

The pictures called "style example" are pages that students and tutors love: colorful, playful, full of drawings, easy to find your way around, with few words. Match their level, then go further than they do. They were made for other subjects, so take nothing from their content and don't rebuild one of them. Do better where they are weak: small text, pale text, a label that touches something.

You have a lot of freedom. The app should feel as if it was designed for this subject and for {{student}} alone.
{{notes}}
## The look

- **A theme** that belongs to the subject. It shows everywhere: in the app's short, catchy name, the header, the banner, the drawings, the words on the buttons, the games, the celebration at the end.
- **Colors.** Every unit has its own lively color and its own icon, and keeps them everywhere: on its card, in its lessons, on its questions, on its bar in the exam score. Never one color for everything.
- **Fonts.** Two Google Fonts: a friendly one with character for headlines and big numbers, a very readable one for the rest.
- **Layout.** Each screen has its own, with something drawn or colorful on it. Never one long column of white boxes. Big things are really big: a number, an icon, a ring, a card that waits to be turned. On a laptop, use the width (about 1,150 pixels) with two to four columns. On a phone (360 pixels wide) there is one column, nothing sticks out sideways, and everything can be tapped with a thumb. The main menu stays within reach while {{student}} scrolls, but takes no more than 110 pixels of the screen: the rest of the header scrolls away.
- **Few words.** {{student}} looks and tries things out, and hardly reads. The drawings explain; words only name things. Apart from the questions and their steps, no text is longer than two lines on a laptop, and a lesson has at most 45 words beside its drawing. Talk to {{student}} like a coach: warm, direct, a little funny.
- **Easy to read.** Text is at least 14 pixels tall (with Tailwind, text-sm is the smallest you use), at least 16 in answer boxes, and stands out clearly from what is behind it: no white on yellow, orange or light green, no pale gray on white.

## The drawings

They are the heart of the app: inline SVG, large, colorful, and made to be played with.

- Every lesson has one big drawing of its own that makes the idea click: a scene, a cutaway, a machine, a map, a timeline, a graph, a before and after. {{student}} changes something, with a slider, a switch or a tap on a part, and the drawing itself shows what follows: what is in it grows, moves, fills up, turns, changes color. A number that changes is not enough. Make the lessons differ: not one slider after another.
- Draw things, not boxes with their names: a flask, a ship, a heart, a wallet. Give them depth with light, shadow and a few details, and something that makes {{student}} smile here and there. Emoji are fine for small things, but not as the main thing.
- **Big.** The drawing is the largest thing in a lesson: on a laptop at least 680 pixels wide and 450 tall. It has viewBox="0 0 600 400" and no text under font-size 26 in it, because a phone shows it at half that size. A drawing beside a question has viewBox="0 0 320 220" and nothing under 16.
- Labels are 1 to 3 words, next to what they name. They never touch each other, a line, or the edge, whatever {{student}} changes.
- Everything is right, whatever {{student}} chooses: true numbers and proportions, the right count, arrows that point at what they mean. So go through every button, every step of a slider and every color of a legend once more, and ask of each: is that true? Two cubes of the same size push the water up equally, whatever they are made of. Numbers and formulas look like those in a textbook: 6.02 × 10²³, not 6.02e23.
- Write small functions for what comes back, such as a flask, a label, an arrow or a graph, and use them often. That way the drawings get rich and the code stays short.

## The screens

- **Home.** A colorful banner that talks to {{student}} and shows that you have read the files, with a large illustration, a ring or another picture of the progress, and one clear button to start or go on. If graded work or the tutor's notes say what went wrong: up to 3 "fix this first" cards, each with a small drawing, that lead to that lesson. What the files say about the real test, as small tiles. The units as a path or a map to walk along, each with its icon, color and progress. Not a list.
- **Lessons.** The units to choose from in one row at the top, on a laptop all of them in sight. Then 2 to 5 short lessons for each unit, one at a time. Each fits on a laptop screen (1280 × 800) without scrolling: its title in one line, the big drawing, and beside it up to 4 small colored cards with an icon and at most 12 words each: the idea and why it is so, a small challenge to solve with the drawing (which notices when it's solved, and cheers), a trick to remember it, the trap the test is waiting for. Buttons to the one before and the next.
- **Walkthrough.** Every question from the files, one at a time, in the color of its unit, with its number from the page. Most have a drawing beside them that was made for this question. {{student}} answers first, and can ask for a hint. After a wrong answer, one line says what went wrong with exactly this answer, and {{student}} tries again. The right answer and 2 to 4 short steps come when it's right, after the second wrong answer, or with a tap on "Show me". A row of number buttons for each unit leads to any question and shows which ones were right at once, right at the second try, or wrong.
- **My misses.** Every question that wasn't right at the first try, in the walkthrough, a quiz or the exam, goes on this pile, and leaves it when {{student}} gets it right there. A button on Home and in Practice shows how many there are and goes through just these, one at a time, each with its second try and its steps. An empty pile says so with a smile.
- **Practice.** A quiz with about 5 new questions for each unit, some to type and some to tap, one try each, with the steps after each and a result at the end. Two quick games for what gets mixed up most in this subject, with a score and a streak. Flashcards with every vocabulary word from the files: an icon and the word, a turn, the meaning in a few words, then "knew it" or "again".
- **Final exam.** New questions like those of the real test: as many and of the same kinds as the files say (25 if they don't, and never more than 50). A start screen, a way to jump between the questions, and a clock if the real test has a time limit. After that a score ring, a bar for each unit, and every miss with its explanation and the way back to the lesson.
- **The tutor asked for this:** {{features}}

## What comes from the files

- Before you write, go through the files page by page and count the topics, the questions and the vocabulary words. Leave nothing out, also when there are 20 pages or more: every topic is in a lesson, every question is in the walkthrough, every vocabulary word is on a card. Few words don't mean fewer topics. The topics of a unit are what its notes explain and what its questions ask for: each gets a lesson of its own, or a button of its own in the drawing of another one, and a lesson's title names nothing that isn't in it. If a question needs a table, a graph or a picture from its page, draw it again with all its numbers.
- Work out each answer yourself, step by step, before you write it down. Answer, hint and steps must agree. If an answer in the files is wrong, use the right one.
- Graded work shows what {{student}} got wrong. Say so at that question, kindly and in one line, together with the steps. That wrong answer is one of its `slips`.
- In the walkthrough, {{student}} types whatever has to be worked out or written down: numbers with their unit, names, formulas. Picking one of four is much easier than that. Questions that have choices in the files keep them, and questions about ideas get 4 choices, the wrong ones from typical mistakes. The Check button is right beside the answer box, and the Enter key does the same.
- **Nothing gives an answer away** before {{student}} has answered: no hint, and no line about a mistake. A graph in a question doesn't have the point marked that the question asks for, and no label says what has to be worked out: that appears with the steps. The gray text in an answer box is "number and unit" or the like, never an example.

## The company

{{company}}

## The code

- One complete HTML file, from <!DOCTYPE html> to </html>, with all CSS and JavaScript inside. Only Google Fonts and the Tailwind CDN may come from elsewhere. No images from elsewhere.
- Keep the lessons, questions and words in compact JavaScript arrays and show them with a few functions. Don't write the same HTML again and again.
- **Every question** is one of these three, with whatever else you need in it:

      { id: 'w1', unit: 1, ask: '…', choices: ['…', '…', '…', '…'], answer: 2, slips: ['…', '…', '', '…'], hint: '…', steps: ['…', '…'] }
      { id: 'w2', unit: 1, ask: '…', number: '12.6 m/s', digits: 3, slips: [['0.0794', 'You divided the time by the distance. Turn it around.']], hint: '…', steps: ['…', '…'] }
      { id: 'w3', unit: 2, ask: '…', words: ['mitochondrion', 'mitochondria'], slips: [['nucleus', 'That one keeps the DNA. Which part makes the energy?']], hint: '…', steps: ['…', '…'] }

  `number` is the right answer with its unit. Add `digits` if the test wants significant figures, `within: 0.2` if it's read off a picture, and `within: 0` if the rounding itself is asked for. `words` are all right spellings; add `exact: true` if capital letters or accents count. `slips` are only for the walkthrough: what went wrong when {{student}} gives this wrong answer, in at most 12 words, without the right answer. For choices, one line at the place of each wrong one; otherwise 1 or 2 typical wrong answers with their line.
- **Our own script checks the answers.** It is already in the page when yours starts. Don't write it and don't load it, only call it:
  - `hub.prepare(list)`, once for every list of questions, before anything is shown. It spreads the right answers over A, B, C and D. So no text says "choice B".
  - `hub.check(question, given)`. `given` is the place of the tapped choice (0 to 3) or the typed text. It understands numbers, powers of ten, fractions, units and names however {{student}} writes them, and returns `{ right, almost, say, solution }`. `almost`: only the unit, the significant figures or a capital letter is off. That is not a wrong answer: {{student}} sees `say` and corrects it, in a quiz too; in the exam it gets half a point. `say` is the line to show: what is missing, or the line from `slips`; if it's empty, show the hint. `solution` is the right answer.
- Progress is saved in localStorage and is still there after a reload. A small "Reset" button erases it, after it has asked.
- The page is used exactly as you write it, so write plain, careful code: every function that a button calls exists, every element that the code looks for is there, and no quote or apostrophe in a text breaks a string.
- A header with backdrop-filter, filter or transform holds everything inside it, also what is position: fixed. So keep a fixed menu outside of it. And nothing is position: sticky anymore when html and body both have overflow-x: hidden.
- For our automatic check: each button of the main menu has data-view="…" with its own short name. Each button or card that opens a unit's lessons has data-unit="…" with the unit's number. Each button that starts a quiz, a game, the flashcards, the misses or the exam has data-start="…" with its own short name.
- The page may be up to 300,000 characters long. If it doesn't fit into one answer, you'll be asked to go on exactly where it stopped. So don't leave anything out, and don't make anything simpler to save space.
- Answer with the HTML alone: no Markdown fences, and no words before or after it.
