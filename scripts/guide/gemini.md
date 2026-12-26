Build a study app for {{student}}: {{subject}}. The files above come from {{student}}'s tutor. {{student}} will use the app on a phone and on a laptop in the days before the test. Your answer is one HTML file.

The pictures called "style example" are pages that students and tutors love: colorful, playful, full of drawings, easy to find your way around, with few words. Match their level, then go further than they do. They were made for other subjects, so take nothing from their content and don't rebuild one of them. Do better where they are weak: small text, pale text, a label that touches something.

You have a lot of freedom. The app should feel as if it was designed for this subject and for {{student}} alone.
{{notes}}
## The look

- **A theme** that belongs to the subject. It shows everywhere: in the app's short, catchy name, the header, the banner, the drawings, the words on the buttons, the games, the celebration at the end.
- **Colors.** Every unit has its own lively color and its own icon, and keeps them everywhere: on its card, in its lessons, on its questions, on its bar in the exam score. Never one color for everything.
- **Fonts.** Two Google Fonts: a friendly one with character for headlines and big numbers, a very readable one for the rest.
- **Layout.** Each screen has its own, with something drawn or colorful on it. Never one long column of white boxes. Big things are really big: a number, an icon, a ring, a card that waits to be turned. On a laptop, use the width (about 1,150 pixels) with two to four columns. On a phone (360 pixels wide) there is one column, nothing sticks out sideways, and everything can be tapped with a thumb. The main menu stays within reach while {{student}} scrolls, but takes no more than 110 pixels of the screen: the rest of the header scrolls away.
- **Few words.** {{student}} looks and tries things out, and hardly reads. The drawings explain; words only name things. Apart from the questions and their steps, no text is longer than two lines on a laptop. Talk to {{student}} like a coach: warm, direct, a little funny.
- **Easy to read.** Text is at least 14 pixels tall (with Tailwind, text-sm is the smallest you use), at least 16 in answer boxes, and stands out clearly from what is behind it: no white on yellow, orange or light green, no pale gray on white.

## The drawings

They are the heart of the app: inline SVG, large, colorful, and made to be played with.

- Every lesson has one big drawing of its own that makes the idea click: a scene, a cutaway, a machine, a map, a timeline, a graph, a before and after. On a laptop it takes about 60% of the width. {{student}} changes something, with a slider, a switch or a tap on a part, and the drawing itself shows what follows: what is in it grows, moves, fills up, turns, changes color. A number that changes is not enough. Make the lessons differ: not one slider after another.
- Draw things, not boxes with their names: a flask, a ship, a heart, a wallet. Give them depth with light, shadow and a few details, and something that makes {{student}} smile here and there. Emoji are fine for small things, but not as the main thing.
- Labels are 1 to 3 words, next to what they name, and at least 14 pixels tall on a phone too. They never touch each other, a line, or the edge, whatever {{student}} changes.
- Everything is right, whatever {{student}} chooses: true numbers and proportions, the right count, arrows that point at what they mean. Numbers and formulas look like those in a textbook: 6.02 × 10²³, not 6.02e23.
- Write small functions for what comes back, such as a flask, a label, an arrow or a graph, and use them often. That way the drawings get rich and the code stays short.

## The screens

- **Home.** A colorful banner that talks to {{student}} and shows that you have read the files, with a large illustration, a ring or another picture of the progress, and one clear button to start or go on. If graded work or the tutor's notes say what went wrong: up to 3 "fix this first" cards, each with a small drawing, that lead to that lesson. What the files say about the real test, as small tiles. The units as a path or a map to walk along, each with its icon, color and progress. Not a list.
- **Lessons.** The units to choose from at the top. Then 2 to 4 short lessons for each unit, one at a time: the big drawing, and beside it a few small colored cards with an icon each: the idea in one sentence, a small challenge to solve with the drawing, a trick to remember it, the trap the test is waiting for. Buttons to the one before and the next.
- **Walkthrough.** Every question from the files, one at a time, in the color of its unit, with its number from the page. Most have a drawing beside them that was made for this question. {{student}} answers first, can ask for a hint, and then sees 2 to 4 short steps to the answer. A row of number buttons for each unit leads to any question and shows which ones were right or wrong.
- **Practice.** A quiz with about 5 new questions for each unit, with a result at the end. Two quick games for what gets mixed up most in this subject, with a score and a streak. Flashcards with every vocabulary word from the files: an icon and the word, a turn, the meaning in a few words, then "knew it" or "again".
- **Final exam.** New questions like those of the real test: as many and of the same kinds as the files say (25 if they don't, and never more than 50). A start screen, a way to jump between the questions, and a clock if the real test has a time limit. After that a score ring, a bar for each unit, and every miss with its explanation and the way back to the lesson.
- **The tutor asked for this:** {{features}}

## What comes from the files

- Before you write, go through the files page by page and count the topics, the questions and the vocabulary words. Leave nothing out, also when there are 20 pages or more: every topic is in a lesson, every question is in the walkthrough, every vocabulary word is on a card. If a question needs a table, a graph or a picture from its page, draw it again with all its numbers.
- Work out each answer yourself, step by step, before you write it down. Answer, hint and steps must agree. If an answer in the files is wrong, use the right one.
- Graded work shows what {{student}} got wrong. Say so at that question, kindly and in one line, together with the steps.
- {{student}} answers with a tap on a tile wherever that's possible: 4 choices, the wrong ones from typical mistakes. Where a number or a word has to be typed, a right answer counts however it's written: with or without spaces, with commas, as a power of ten, in capital letters or not. Compare numbers as numbers, so that 3, 3.0 and 3.000 are the same, and know every usual way to write the unit (M, mol/L, molar).
- **Nothing gives an answer away** before {{student}} has answered. A graph in a question doesn't have the point marked that the question asks for, and no label says what has to be worked out: that appears with the steps. The gray text in an answer box is "number and unit" or the like, never an example.

## The company

{{company}}

## The code

- One complete HTML file, from <!DOCTYPE html> to </html>, with all CSS and JavaScript inside. Only Google Fonts and the Tailwind CDN may come from elsewhere. No images from elsewhere.
- Keep the lessons, questions and words in compact JavaScript arrays and show them with a few functions. Don't write the same HTML again and again.
- The right answers are spread evenly over A, B, C and D. Code does that better than you. Run this once for every list of questions with choices, before anything is shown, with your own names for the fields. So no text says "choice B".

      let turn = 0; // the same places at every visit
      const mix = (questions) => questions.filter((q) => q.choices).forEach((q) => {
        const to = [2, 0, 3, 1, 3, 0, 2, 1, 0, 3, 1, 2][turn++ % 12] % q.choices.length;
        [q.choices[q.answer], q.choices[to]] = [q.choices[to], q.choices[q.answer]];
        q.answer = to;
      });

- Progress is saved in localStorage and is still there after a reload. A small "Reset" button erases it, after it has asked.
- The page is used exactly as you write it, so write plain, careful code: every function that a button calls exists, every element that the code looks for is there, and no quote or apostrophe in a text breaks a string.
- A header with backdrop-filter, filter or transform holds everything inside it, also what is position: fixed. So keep a fixed menu outside of it. And nothing is position: sticky anymore when html and body both have overflow-x: hidden.
- For our automatic check: each button of the main menu has data-view="…" with its own short name. Each button or card that opens a unit's lessons has data-unit="…" with the unit's number. Each button that starts a quiz, a game, the flashcards or the exam has data-start="…" with its own short name.
- The page may be up to 300,000 characters long. If it doesn't fit into one answer, you'll be asked to go on exactly where it stopped. So don't leave anything out, and don't make anything simpler to save space.
- Answer with the HTML alone: no Markdown fences, and no words before or after it.
