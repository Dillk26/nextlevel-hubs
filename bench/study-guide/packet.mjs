// A made-up final exam review of 20 pages, like the ones tutors upload. Every question has one right answer. The AI only
// gets the pages that make.mjs draws from this file; the answers stay here.
const round = (value, digits) => Number(value).toPrecision(digits);

// What the drawings show. The answers below are worked out from the same numbers.
export const drawn = {
  cylinder: { from: 30, to: 40, volume: 36.5 }, // mL
  boxes: { A: 'gas', B: 'solid', C: 'liquid' },
  atom: { protons: 11, neutrons: 12, shells: [2, 8, 1] },
  groups: { A: 'alkali metals', B: 'transition metals', C: 'halogens', D: 'noble gases' },
  mixture: { hydrogen: 6, oxygen: 2 }, // molecules before 2 H₂ + O₂ → 2 H₂O
  gas: { constant: 12 }, // L·atm at a constant temperature
  salt: [[0, 15], [20, 30], [40, 60], [60, 110]], // °C, grams of salt K that dissolve in 100 g of water
  energy: { reactants: 40, peak: 100, products: 20 }, // kJ
  decay: { start: 80, halfLife: 6 }, // grams, days
  curve: [[0, -15], [3, 15], [8, 15], [14, 75], [24, 75], [27, 105]], // substance Z in the lab: minutes, °C
};
const { cylinder, boxes, atom, groups, mixture, gas, energy, decay } = drawn;

// [question, answer, the drawing above it]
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
      ['Read the volume in the graduated cylinder to the nearest tenth of a milliliter.', `${cylinder.volume} mL`, 'cylinder'],
      ['Which box shows a solid, which one a liquid and which one a gas?', Object.entries(boxes).map(([box, state]) => `${box} ${state}`).join(', '), 'boxes'],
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
      ['This model shows a neutral atom. Which element is it, and what is its mass number?', `sodium, ${atom.protons + atom.neutrons}`, 'atom'],
      ['Name the four shaded groups A, B, C and D.', Object.entries(groups).map(([letter, name]) => `${letter} ${name}`).join(', '), 'groups'],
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
      ['The lone pairs are missing in this Lewis structure of water. How many lone pairs belong on the oxygen atom?', '2', 'lewis'],
      ['Name the molecular shape of each molecule: CO₂, H₂O and CH₄.', 'CO₂ linear, H₂O bent, CH₄ tetrahedral', 'shapes'],
    ],
  },
  {
    title: 'Unit 4: Reactions and Stoichiometry',
    notes: ['Grams → moles → mole ratio → moles → grams. 1 mole = 6.02 × 10²³ particles.', 'The limiting reactant runs out first. Percent yield = actual ÷ theoretical × 100.'],
    questions: [
      ['Balance: __ C₃H₈ + __ O₂ → __ CO₂ + __ H₂O', '1, 5, 3, 4'],
      ['Balance: __ Al + __ O₂ → __ Al₂O₃', '4, 3, 2'],
      ['What type of reaction is 2 KClO₃ → 2 KCl + 3 O₂?', 'decomposition'],
      ['Find the molar mass of Ca(OH)₂. (Ca 40.08, O 16.00, H 1.01)', `${(40.08 + 2 * (16 + 1.01)).toFixed(2)} g/mol`],
      ['How many moles are in 45.0 g of H₂O (18.02 g/mol)?', `${round(45 / 18.02, 3)} mol`],
      ['How many molecules are in 0.350 mol of CO₂?', `${round((0.35 * 6.02e23) / 1e23, 3)} × 10²³`],
      ['The box shows hydrogen and oxygen before they react: 2 H₂ + O₂ → 2 H₂O. Which one runs out first, and how many H₂O molecules can form?', `${mixture.oxygen * 2 < mixture.hydrogen ? `O₂, ${mixture.oxygen * 2}` : `H₂, ${mixture.hydrogen}`} molecules of H₂O`, 'mixture'],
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
      ['A gas fills 2.00 L at 1.00 atm and 300. K. What is its volume at 2.00 atm and 450. K?', `${round((1 * 2 * 450) / (300 * 2), 3)} L`],
      ['The graph shows a gas at a constant temperature. What is its volume at 3 atm?', `${gas.constant / 3} L`, 'gas'],
      ['Work out the volume of the same gas at 5 atm.', `${gas.constant / 5} L`],
    ],
  },
  {
    title: 'Unit 6: Solutions, Acids and Bases',
    notes: ['Molarity (M) = moles of solute ÷ liters of solution. When you dilute: M₁V₁ = M₂V₂.', 'pH = −log[H⁺] and pH + pOH = 14. Below 7 is acidic, above 7 is basic. Acid + base → salt + water.'],
    questions: [
      ['What is the molarity of 0.500 mol of NaCl in 2.00 L of solution?', `${round(0.5 / 2, 3)} M`],
      ['How many grams of NaOH (40.00 g/mol) do you need for 500. mL of a 0.200 M solution?', `${round(0.5 * 0.2 * 40, 3)} g`],
      ['50.0 mL of 6.00 M HCl is diluted to 300. mL. What is the new molarity?', `${round((50 * 6) / 300, 3)} M`],
      ['What is the pH of a solution with [H⁺] = 1.0 × 10⁻³ M?', `${(-Math.log10(1e-3)).toFixed(2)}`],
      ['A cleaner has a pH of 11. Is it acidic or basic, and what is its pOH?', `basic, ${14 - 11}`],
      ['Complete the neutralization: HCl + NaOH → ____ + ____', 'NaCl + H₂O'],
      ['25.0 mL of HCl is neutralized by 20.0 mL of 0.100 M NaOH. What is the molarity of the HCl?', `${round((20 * 0.1) / 25, 3)} M`],
      ['How many grams of salt K dissolve in 100 g of water at 40 °C?', `${drawn.salt[2][1]} g`, 'salt'],
      ['80 g of salt K is stirred into 100 g of water at 40 °C. How much of it stays undissolved?', `${80 - drawn.salt[2][1]} g`],
    ],
  },
  {
    title: 'Unit 7: Energy and Reaction Rates',
    notes: ['q = m · c · ΔT. For water, c = 4.18 J/(g·°C). Exothermic: heat goes out, ΔH is negative. Endothermic: heat goes in, ΔH is positive.', 'Activation energy is the hill the reactants have to climb. A catalyst makes the hill lower and is not used up.'],
    questions: [
      ['How much heat warms 50.0 g of water from 20.0 °C to 62.0 °C?', `${Number(round(50 * 4.18 * 42, 3)).toLocaleString('en-US')} J (${round((50 * 4.18 * 42) / 1000, 3)} kJ)`],
      ['A 25.0 g piece of metal takes in 450. J and warms from 20.0 °C to 60.0 °C. What is its specific heat?', `${round(450 / (25 * 40), 3)} J/(g·°C)`],
      ['What is the activation energy of the reaction in the diagram?', `${energy.peak - energy.reactants} kJ`, 'energy'],
      ['What is ΔH for the same reaction, and is it exothermic or endothermic?', `${energy.products - energy.reactants} kJ, exothermic`.replace('-', '−')],
      ['Which one does NOT make a reaction faster?   A) a higher temperature   B) a catalyst   C) bigger pieces of the solid   D) a higher concentration', 'C) bigger pieces of the solid'],
      ['Ice melts in your hand. Does the ice take in heat or give it off, and is that exothermic or endothermic?', 'takes in heat, endothermic'],
    ],
  },
  {
    title: 'Unit 8: Nuclear Chemistry',
    notes: ['Alpha = ⁴₂He, stopped by paper. Beta = ⁰₋₁e, stopped by aluminum foil. Gamma = pure energy, needs thick lead.', 'In a nuclear equation, the top numbers add up to the same on both sides. So do the bottom numbers. After each half-life, half is left.'],
    questions: [
      ['Complete: ²³⁸₉₂U → ⁴₂He + ____', '²³⁴₉₀Th (thorium-234)'],
      ['Complete: ¹⁴₆C → ⁰₋₁e + ____', '¹⁴₇N (nitrogen-14)'],
      ['What is the half-life of isotope Q in the graph?', `${decay.halfLife} days`, 'decay'],
      ['How many grams of isotope Q are left after 18 days?', `${decay.start / 2 ** (18 / decay.halfLife)} g`],
      ['Iodine-131 has a half-life of 8 days. What fraction of it is left after 24 days?', `1/${2 ** (24 / 8)}`],
      ['Does the sun make its energy by fission or by fusion?', 'fusion'],
    ],
  },
];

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

// Two graded quizzes: [question, right answer, the student's own answer]
export const quizzes = [
  {
    title: 'Quiz: Bonding and Naming',
    questions: [
      ['Name CuCl₂.', 'copper(II) chloride', 'copper chloride'],
      ['Write the formula of magnesium nitrate.', 'Mg(NO₃)₂', 'Mg(NO₃)₂'],
      ['Name CO.', 'carbon monoxide', 'carbon monoxide'],
      ['What is the molecular shape of CO₂?', 'linear', 'bent'],
      ['Is the bond between K and Br ionic or covalent?', 'ionic', 'ionic'],
    ],
  },
  {
    title: 'Quiz: Gases and Moles',
    questions: [
      ['Convert −23 °C to kelvins.', '250 K', '250 K'],
      ['A balloon holds 4.00 L at 20 °C. What is its volume at 40 °C and the same pressure?', `${round((4 * 313) / 293, 3)} L`, '8.00 L'],
      ['How many moles are in 22.0 g of CO₂ (44.01 g/mol)?', `${round(22 / 44.01, 3)} mol`, '2.00 mol'],
      ['At constant temperature, are pressure and volume directly or inversely related?', 'inversely', 'inversely'],
      ['A gas in a rigid tank is at 2.00 atm and 300 K. What is its pressure at 450 K?', `${round((2 * 450) / 300, 3)} atm`, '1.33 atm'],
    ],
  },
];

export const vocabulary = [
  ['matter', 'element', 'compound', 'mixture', 'density', 'accuracy', 'precision', 'atomic number', 'mass number', 'isotope', 'valence electron', 'ion', 'cation', 'anion', 'electronegativity', 'ionization energy', 'ionic bond', 'covalent bond', 'polar molecule', 'reactant', 'product', 'coefficient', 'mole', 'molar mass', 'limiting reactant', 'theoretical yield', 'percent yield', 'pressure', 'absolute zero', 'ideal gas'],
  ['solute', 'solvent', 'saturated', 'solubility', 'molarity', 'dilution', 'acid', 'base', 'pH', 'indicator', 'neutralization', 'titration', 'salt', 'exothermic', 'endothermic', 'enthalpy', 'specific heat', 'calorimeter', 'activation energy', 'catalyst', 'reaction rate', 'concentration', 'radioactive', 'alpha particle', 'beta particle', 'gamma ray', 'half-life', 'fission', 'fusion', 'chain reaction'],
];

// Things that are only in the student's own class notes. A good guide uses them.
export const notes = {
  test: 'TEST: 40 multiple choice + 4 problems, 90 min. We get a periodic table, NO formula sheet!',
  diatomic: 'H O F Br I N Cl',
  sandwich: { bread: 10, cheese: 4 }, // 2 bread + 1 cheese → 1 sandwich
  ph: [['lemon', 2], ['coffee', 5], ['water', 7], ['soap', 10], ['bleach', 13]],
};

// What the tutor fills in on the form
export const request = {
  studentName: 'Sam',
  subjectInfo: 'Chemistry Fall Final (Units 1-8 + 60 vocab)',
  features: 'Teach each topic with visuals & make it engaging, Walk through each question one by one with step-by-step explanations, Practice tests for each subject / unit, Full final practice exam, Interactive flashcards & vocabulary drills',
  extraNotes: 'Sam got 3 out of 5 on the bonding quiz and 2 out of 5 on the gases quiz (photos attached) and mixes up limiting reactant and percent yield. The teacher takes off points for missing units and wrong significant figures.',
};

// Every question with its answer, numbered as on the pages
let n = 0;
export const key = [
  ...units.flatMap((u) => u.questions.map(([question, answer]) => ({ id: String(++n), question, answer }))),
  ...lab.questions.map(([question, answer], i) => ({ id: `lab ${i + 1}`, question, answer })),
  ...quizzes.flatMap((quiz, q) => quiz.questions.map(([question, answer], i) => ({ id: `quiz ${q + 1}.${i + 1}`, question, answer }))),
];

if (process.argv[1] === import.meta.filename) for (const k of key) console.log(`${k.id.padEnd(9)} ${k.answer.padEnd(40)} ${k.question}`);
