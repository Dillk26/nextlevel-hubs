Design and build a study app for {{student}}: {{subject}}. It is one HTML file. {{student}} will use it on a phone and on a laptop in the days before the test.

## The look we want

The pictures called "style example" are pages that students and tutors love. Match their level: colorful, playful, full of drawings, easy to find your way around. Then go further than they do. They were made for other subjects, so take nothing from their content and don't rebuild one of them. Do better where they are weak: small text, pale text, a label that touches something.

You have a lot of freedom. It should feel as if it was designed for this subject and for {{student}} alone. Before you write any code, decide:

1. A theme that belongs to this subject, and a short, catchy name for the hub. The theme shows in the header, the drawings, the icons and the words on the buttons.
2. A palette of 4 to 6 lively colors, on a background with a soft tint. Every unit gets its own color and its own icon and keeps both everywhere: on its card, in its lesson, on its questions, on its bar in the exam score.
3. Two fonts from Google Fonts: a friendly one with character for headings and big numbers, and a very readable one for the rest.
4. For every unit, the one picture that makes it click, and what {{student}} can do with that picture.

## Show it, don't write it

- Build each lesson around one big, colorful drawing that does the explaining: a scene, a map, a cutaway, a machine, a timeline, a graph, a before and after. On a laptop it takes at least half of the lesson's first screen. The words go into the drawing as short labels, in the color of the thing they name.
- Every lesson has something to do near the top: tap the parts of the drawing, drag a slider, sort things into groups, build something, switch between before and after, predict and then check. The drawing itself has to change when {{student}} does it.
- Around the drawing come a few small colored cards with one idea each, 20 words at most: a memory trick, a test trap, "think of it like…", how to spot it, a formula with its parts in color.
- No paragraphs. Apart from the questions themselves, no text is longer than two lines on a laptop. What needs more room becomes a drawing, a table with colored cells, or steps that open one by one.
- Header, menu and buttons are the same everywhere, but every lesson has its own layout. What it is about decides how it looks.

## The parts

- **Home.** A colorful banner with a big headline that talks to {{student}} like a coach who has read the files, a ring that shows the progress, and one clear button to start or go on. If the files hold graded work: a "fix this first" card for each mistake that leads to the right spot. Then the units as a path or map to walk along, not as a list.
- **Lessons.** One for each unit or big topic in the files. Each ends with 2 or 3 quick questions and a button to the next stop.
- **Walkthrough.** Every question from the files, one at a time, with its number from the page, in the color of its unit, and with the drawing, graph or table it needs beside it. {{student}} answers first, can ask for a hint, and then sees the solution as 2 to 4 short steps with the important numbers in color. A row of number buttons for each unit leads to any question.
- **Practice.** A quiz with new questions for each unit, with feedback after every answer. One or two quick games, such as matching, sorting, or a speed round with a streak. Flashcards with every vocabulary word from the files, each with an emoji or a small drawing that helps to remember it.
- **Final exam.** A full practice exam with new questions, like the real one. Then a score ring, a bar for each unit, and every miss with its explanation and the way back to the lesson.
- **Asked for by the tutor:** {{features}}
- Progress is saved in localStorage, and a Reset button clears it.

The files can be 20 pages or more. Cover every topic, every question and every vocabulary word in them, but never show it all at once: first the unit, then the lesson, then the details on a tap.
{{notes}}
## Craft

- On a laptop, use the width (about 1,150 pixels) with two to four columns. On a phone (390 pixels wide) there is one column, nothing sticks out sideways, the menu fits, and everything can be tapped with a thumb.
- Text is at least 14 pixels tall, at least 16 in answer boxes, and stands out clearly from what is behind it: no white on yellow, orange or light green, no pale gray on white.
- Drawings also have to work in the 350 pixels they get on a phone. A frame (viewBox) about 500 wide with labels of 17 or more does. Give a very wide drawing, such as a timeline, an upright version for the phone.
- Labels never touch each other, a line, or the edge of their box. Work out where they go before you draw: a letter is about 0.6 times as wide as the text is tall.
- Inside an SVG, use only SVG tags: tspan, never b, strong, sub or span. A browser ends the drawing there.
- Drawings are correct: the right numbers and proportions, and arrows that point at what they mean.
- Small, quick animations: a card that lifts, a bar that fills, a little celebration after a finished quiz. None for people who turned motion off (prefers-reduced-motion).

An earlier version was turned down. Avoid what it did:

- one long column of white boxes, each with a heading, two sentences, a small pale figure, and a stack of answers as wide as the page
- one blue for everything, the computer's standard font, and no icons
- a home page made of lists and tables
- the same layout for every lesson
- sentences that explain what a drawing could show

## The company

{{company}}

## Right answers

- Work out every answer step by step in your thinking before you write it down, also for questions you make up. The answer marked correct, the grading and the explanation must agree.
- Where {{student}} types an answer, accept every usual way to write a right one: with or without a space before the unit, the unit as a word or a symbol, 1.2e3 or 1.2 x 10^3, small numbers typed as normal ones.

## The file

- Return only the HTML, from <!DOCTYPE html> to </html>, with nothing before or after it.
- All CSS and JavaScript is inside the file. Only Google Fonts may be loaded from elsewhere. Draw everything as inline SVG or with CSS, and use emoji as icons. No image links.
- The file can be up to about 130,000 characters. Spend them on drawings and things to do, not on sentences. Keep questions and cards in compact JavaScript arrays, and let small functions draw what comes back often. Write each lesson's main drawing and its interaction by hand.
- For our automatic check: each button of the main menu has data-view="…" with its own short name, each button or card that opens a lesson has data-unit="…", and each button that starts a quiz, a game or the exam has data-start="…".
