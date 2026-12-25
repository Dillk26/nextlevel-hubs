// A made-up final exam review, like the ones tutors upload. Every question has one right answer. The AI only gets the pages
// that make.mjs draws from this file; the answers stay here.
const round = (value, digits) => Number(value).toPrecision(digits);

export const units = [
  {
    title: 'Unit 1: Matter and Measurement',
    notes: ['Density = mass ÷ volume. Physical changes keep the substance the same. Chemical changes make a new one.', 'Your answer can only have as many significant figures as the least precise number you used (multiplying and dividing).'],
    questions: [
      ['How many significant figures are in 0.00450 m?', '3'],
      ['Round 28.4635 g to three significant figures.', '28.5 g'],
      ['A 35.0 mL sample of a liquid has a mass of 27.6 g. What is its density?', `${round(27.6 / 35.0, 3)} g/mL`],
      ['Convert 0.0825 km to centimeters.', '8,250 cm (8.25 × 10³ cm)'],
      ['Which one is a chemical change?   A) ice melting   B) iron rusting   C) sugar dissolving in water   D) rubbing alcohol evaporating', 'B) iron rusting'],
      ['A metal cube is 2.00 cm on each side and has a mass of 71.7 g. Find its density and identify it: aluminum 2.70 g/cm³, iron 7.87 g/cm³, copper 8.96 g/cm³, lead 11.3 g/cm³.', `${round(71.7 / 8, 3)} g/cm³, copper`],
    ],
  },
  {
    title: 'Unit 2: Atoms and the Periodic Table',
    notes: ['Mass number = protons + neutrons. Isotopes of an element differ in neutrons.', 'Atomic radius gets larger down a group and smaller across a period. Electronegativity does the opposite.'],
    questions: [
      ['How many neutrons are in an atom of iron-56 (atomic number 26)?', `${56 - 26}`],
      ['Element X has two isotopes: X-63 (62.93 u, 69.15%) and X-65 (64.93 u, 30.85%). What is its average atomic mass?', `${round(62.93 * 0.6915 + 64.93 * 0.3085, 4)} u`],
      ['Write the full electron configuration of sulfur (atomic number 16).', '1s² 2s² 2p⁶ 3s² 3p⁴'],
      ['How many valence electrons does an atom of phosphorus have?', '5'],
      ['Which atom has the largest radius: Na, Mg, Cl or K?', 'K'],
      ['Put F, N and O in order from lowest to highest electronegativity.', 'N < O < F'],
      ['How many electrons does a Ca²⁺ ion have?', `${20 - 2}`],
    ],
  },
  {
    title: 'Unit 3: Bonding and Naming',
    notes: ['Difference in electronegativity: below 0.5 is nonpolar covalent, 0.5 to 1.7 is polar covalent, above 1.7 is ionic.', 'Use Roman numerals for metals with more than one charge. Use Greek prefixes for two nonmetals.'],
    questions: [
      ['Write the formula of aluminum sulfate.', 'Al₂(SO₄)₃'],
      ['Name Fe₂O₃.', 'iron(III) oxide'],
      ['Name N₂O₄.', 'dinitrogen tetroxide'],
      ['Write the formula of ammonium phosphate.', '(NH₄)₃PO₄'],
      ['What is the molecular shape of NH₃?', 'trigonal pyramidal'],
      ['Electronegativity: H 2.20, Cl 3.16. What type of bond joins H and Cl?', `polar covalent (difference ${(3.16 - 2.2).toFixed(2)})`],
      ['How many atoms in total are in one formula unit of Ca(NO₃)₂?', `${1 + 2 * (1 + 3)}`],
    ],
  },
  {
    title: 'Unit 4: Reactions and Stoichiometry',
    notes: ['Grams → moles → mole ratio → moles → grams. 1 mole = 6.02 × 10²³ particles.', 'The limiting reactant runs out first. Percent yield = actual ÷ theoretical × 100.'],
    questions: [
      ['Balance: __ C₃H₈ + __ O₂ → __ CO₂ + __ H₂O', '1, 5, 3, 4'],
      ['What type of reaction is 2 KClO₃ → 2 KCl + 3 O₂?', 'decomposition'],
      ['Find the molar mass of Ca(OH)₂. (Ca 40.08, O 16.00, H 1.01)', `${(40.08 + 2 * (16 + 1.01)).toFixed(2)} g/mol`],
      ['How many moles are in 45.0 g of H₂O (18.02 g/mol)?', `${round(45 / 18.02, 3)} mol`],
      ['How many molecules are in 0.350 mol of CO₂?', `${round((0.35 * 6.02e23) / 1e23, 3)} × 10²³`],
      ['N₂ + 3 H₂ → 2 NH₃. How many grams of NH₃ (17.04 g/mol) form from 42.0 g of N₂ (28.02 g/mol) and plenty of H₂?', `${round((42 / 28.02) * 2 * 17.04, 3)} g`],
      ['Same reaction: 28.0 g of N₂ is mixed with 5.00 g of H₂ (2.02 g/mol). Which reactant is limiting, and how many grams of NH₃ can form?', `H₂, ${round((5 / 2.02) * (2 / 3) * 17.04, 3)} g`],
      ['In the last problem, 21.5 g of NH₃ is collected. What is the percent yield?', `${round((21.5 / ((5 / 2.02) * (2 / 3) * 17.04)) * 100, 3)}%`],
    ],
  },
  {
    title: 'Unit 5: Gases',
    notes: ['P₁V₁ = P₂V₂ (constant temperature). V₁/T₁ = V₂/T₂ (constant pressure). PV = nRT with R = 0.0821 L·atm/(mol·K).', 'Temperatures must be in kelvins: K = °C + 273. One mole of gas fills 22.4 L at STP.'],
    questions: [
      ['A gas fills 3.50 L at 1.20 atm. What is its volume at 0.800 atm and the same temperature?', `${round((1.2 * 3.5) / 0.8, 3)} L`],
      ['A gas fills 2.00 L at 27 °C. What is its volume at 127 °C and the same pressure?', `${round((2 * 400) / 300, 3)} L`],
      ['How many moles of gas are in a 5.00 L tank at 2.00 atm and 300. K?', `${round((2 * 5) / (0.0821 * 300), 3)} mol`],
      ['What is the volume of 0.750 mol of gas at STP?', `${round(0.75 * 22.4, 3)} L`],
    ],
  },
];

// Temperature of the substance, minute by minute: solid, melting, liquid, boiling, gas
export const curve = [[0, -15], [3, 15], [8, 15], [14, 75], [24, 75], [27, 105]];
export const lab = {
  title: 'Lab: Heating Curve of Substance Z',
  notes: ['Substance Z was heated at a steady rate. It starts as a solid.'],
  questions: [
    ['What is the melting point of Z?', '15 °C'],
    ['Between which minutes was Z boiling?', 'minutes 14 to 24'],
    ['In what state was Z at minute 10?', 'liquid'],
    ['How many minutes did it take to melt all of Z?', `${8 - 3} minutes`],
    ['How fast did the temperature of the liquid rise, in °C per minute?', `${(75 - 15) / (14 - 8)} °C per minute`],
  ],
};

// A graded quiz with the student's own answers: two right, three wrong
export const quiz = {
  title: 'Quiz: Gases and Moles',
  questions: [
    ['Convert −23 °C to kelvins.', '250 K', '250 K'],
    ['A balloon holds 4.00 L at 20 °C. What is its volume at 40 °C and the same pressure?', `${round((4 * 313) / 293, 3)} L`, '8.00 L'],
    ['How many moles are in 22.0 g of CO₂ (44.01 g/mol)?', `${round(22 / 44.01, 3)} mol`, '2.00 mol'],
    ['At constant temperature, are pressure and volume directly or inversely related?', 'inversely', 'inversely'],
    ['A gas in a rigid tank is at 2.00 atm and 300 K. What is its pressure at 450 K?', `${round((2 * 450) / 300, 3)} atm`, '1.33 atm'],
  ],
};

export const vocabulary = ['matter', 'element', 'compound', 'mixture', 'density', 'accuracy', 'precision', 'atomic number', 'mass number', 'isotope', 'valence electron', 'ion', 'cation', 'anion', 'electronegativity', 'ionization energy', 'ionic bond', 'covalent bond', 'polar molecule', 'reactant', 'product', 'coefficient', 'mole', 'molar mass', 'limiting reactant', 'theoretical yield', 'percent yield', 'pressure', 'absolute zero', 'ideal gas'];

// What the tutor fills in on the form
export const request = {
  studentName: 'Sam',
  subjectInfo: 'Chemistry Fall Final (Units 1-5 + 30 vocab)',
  features: 'Teach each topic with visuals & make it engaging, Walk through each question one by one with step-by-step explanations, Practice tests for each subject / unit, Full final practice exam, Interactive flashcards & vocabulary drills',
  extraNotes: 'Sam got 2 out of 5 on the last quiz (photo attached) and mixes up limiting reactant and percent yield. The teacher takes off points for missing units and wrong significant figures.',
};

// Every question with its answer, numbered as on the pages
let n = 0;
export const key = [
  ...units.flatMap((u) => u.questions.map(([question, answer]) => ({ id: String(++n), question, answer }))),
  ...lab.questions.map(([question, answer], i) => ({ id: `lab ${i + 1}`, question, answer })),
  ...quiz.questions.map(([question, answer], i) => ({ id: `quiz ${i + 1}`, question, answer })),
];

if (process.argv[1] === import.meta.filename) for (const k of key) console.log(`${k.id.padEnd(7)} ${k.answer.padEnd(34)} ${k.question}`);
