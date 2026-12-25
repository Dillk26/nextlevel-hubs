Design and build the screens of {{student}}'s study app "{{name}}": {{subject}}. {{student}} will use it on a phone and on a laptop in the days before the test.

Others are making the drawings of the lessons, the questions and the words at this moment. You get all of it as data, with tools that show it (see below). You make everything around it: the design, the way through the app, and the games. Your answer is one HTML file.

## The look we want

The pictures called "style example" are pages that students and tutors love. Match their level: colorful, playful, full of pictures, easy to find your way around. Then go further than they do. They were made for other subjects, so take nothing from their content and don't rebuild one of them. Do better where they are weak: small text, pale text, a label that touches something.

You have a lot of freedom. It should feel as if it was designed for this subject and for {{student}} alone.

**Theme.** {{theme}} It shows in the header, the banner, the icons, the shapes behind things, the words on the buttons, the games, and the celebration at the end.

**Colors and fonts** are decided (see below). Each unit keeps its color and its icon everywhere: on its card, in its lessons, on its questions, on its bar in the exam score.

## Few words, much to see

- In a lesson the drawing is the star. On a laptop it takes about 60% of the width, and the whole drawing with its controls fits on the first screen. Beside it are a few small colored cards with an icon each: the idea, the challenge, the trick, the trap. On a phone the drawing comes first.
- Every screen has something drawn or colorful on it. Draw what belongs to the theme yourself, large and in the same style as the other drawings: {{style}}
- No paragraphs. Apart from the questions, no text is longer than two lines on a laptop.
- Each screen has its own layout. Big things are really big: a number, an icon, a ring, a card that waits to be turned.
- Things react: a card lifts, a bar fills, a tile turns green, a finished quiz gets a celebration. Quick and small, and none of it for people who turned motion off (prefers-reduced-motion).

## The screens

- **Home.** A colorful banner with the headline, a large illustration, a ring or another picture of the progress, and one clear button to start or go on. If there are "fixes": a "fix this first" card for each, with a small drawing of the topic, that leads to its stop. The facts about the test as small tiles. The units as a path or a map to walk along, each with its icon, color and progress. Not a list.
- **Lessons.** The units to choose from at the top. Then one stop at a time, with buttons to the one before and the next, and dots or steps that show which ones are done. After a unit's last stop: on to its questions or to the next unit.
- **Walkthrough.** Every question from the files, one at a time, in the color of its unit, with its number from the page. A row of number buttons for each unit leads to any of them and shows which ones were right, almost right or wrong.
- **Practice.** A quiz with the new questions for each unit, with its result at the end. The sorting games. A quick game with the words, such as pairs to match, or a speed round with a streak. Flashcards with every word: the icon and the word, a turn, the meaning, then "knew it" or "again". If there are formulas, a colorful sheet with all of them.
- **Final exam.** A start screen with the facts about the real test. Then all questions, with a way to jump between them, and a clock if the real test has a time limit. After that a score ring, a bar for each unit, and every miss with its explanation and the way back to the lesson.
- **The tutor asked for this:** {{features}}
{{notes}}
An earlier version was turned down. Avoid what it did:

- one long column of white boxes, each with a heading, two sentences, a small pale figure, and a stack of answers as wide as the page
- one blue for everything, and no icons
- a home page made of lists and tables
- sentences that explain what a drawing could show

## Craft

- On a laptop, use the width (about 1,150 pixels) with two to four columns. On a phone (360 to 390 pixels) there is one column, nothing sticks out sideways, and everything can be tapped with a thumb. The menu has at most five entries. On a phone it is best at the bottom edge, with a solid background.
- A header with backdrop-filter, filter or transform holds everything inside it, also what is position: fixed. So keep a fixed menu outside of it.
- Text is at least 14 pixels tall, at least 16 in answer boxes, and stands out clearly from what is behind it: no white on yellow, orange or light green, no pale gray on white.
- Write one CSS rule for each part and don't let two parts share a class name by accident. The texts in GUIDE have `<b>` and `<i>` in the middle of a sentence, so don't use these tags for headings or labels.

## The company

{{company}}

{{tools}}

## Your file

- Return only the HTML, from <!DOCTYPE html> to </html>, with nothing before or after it. All CSS and JavaScript is inside. No links to other files, no images from elsewhere: use inline SVG, CSS and emoji.
- Don't write any content of the lessons, questions or words into it. It comes from GUIDE.
- For our automatic check: each button of the main menu has data-view="…" with its own short name. Each button or card that opens a unit's lessons has data-unit="…" with the unit's number. Each button that starts a quiz, a game, the flashcards or the exam has data-start="…" with its own short name.
