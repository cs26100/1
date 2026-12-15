export const WEEK_SPACING = 1024;
export const GROUP_ACCESS = {
A:["707AECFC"],
B:["707AECFC"],
C:["707AECFC"],
};
const rng = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const F_MAP1_TEMPLATE = {
  sat: { transform:"translate(0,277)", slots:[
    {x:827,y:0,w:125,h:415},
    {x:680,y:0,w:145,h:415},
    {x:535,y:0,w:145,h:415}
  ]},
  sun: { transform:"translate(0,695)", slots:[
    {x:408,y:0,w:126,h:585.5},
    {x:148,y:0,w:258,h:585.5},
    {x:0,y:0,w:147,h:585.5}
  ]},
  tue: { transform:"translate(0,1352)", slots:[
    {x:827,y:0,w:125,h:471},
    {x:534,y:0,w:145,h:471},
    {x:409,y:0,w:125,h:471},
    {x:148,y:0,w:254,h:471}
  ]},
  wed: { transform:"translate(0,1828)", slots:[
    {x:829,y:0,w:123,h:417},
    {x:680,y:0,w:149,h:417}
  ]}
};
const F_MAP2_TEMPLATE = {
  sat: { transform:"translate(0,277)", slots:[
    {x:827,y:0,w:125,h:415},
    {x:680,y:0,w:145,h:415},
    {x:535,y:0,w:145,h:415}
  ]},
  sun: { transform:"translate(0,695)", slots:[
    {x:408,y:0,w:126,h:585.5},
    {x:148,y:0,w:258,h:585.5},
    {x:0,y:0,w:147,h:585.5}
  ]},
  tue: { transform:"translate(0,1352)", slots:[
    {x:680,y:0,w:149,h:471},
    {x:534,y:0,w:145,h:471},
    {x:409,y:0,w:125,h:471},
    {x:148,y:0,w:254,h:471}
  ]},
  wed: { transform:"translate(0,1828)", slots:[
    {x:829,y:0,w:123,h:417},
    {x:680,y:0,w:149,h:417}
  ]}
};

// ───── قالب بسيط (slot وهمي) للمجموعات A/B/C/D/E ─────
const MINIMAL_TEMPLATE = {
  sat: { transform:"translate(0,1024)", slots:[{x:1023,y:2453,w:1,h:1}] }
};

// ═══════════════════════════════════════════════════════
// البيانات
// ═══════════════════════════════════════════════════════
export const GROUP_DATA = {

F: {
  maps: [
    {
      number: 1,
      image: 'image/F/01.webp',
      weeks: rng(1,11),
      template: F_MAP1_TEMPLATE
    },
    {
      number: 2,
      image: 'image/F/02.webp',
      weeks: rng(12, 13),
      template: F_MAP2_TEMPLATE
    }
  ],
  13:{
    tue:[{cls:"m s",href:"./X.pdf"},"o","o","o"],
    sun:[{cls:"m ",href:"./X.pdf"},{cls:"m l",href:"./Business/Lecture/09_Leader ship and Decision Making.pdf"},"x"],
    sat:[{cls:"m ",href:"./X.pdf"},"x","x"],
  },
  12:{
    wed:[{cls:"m l",href:"./Precalculus/Lecture/08_The binomial theorem.pdf"},{cls:"m ",href:"./X.pdf"}],
    sun:["x","x",{cls:"m ",href:"./X.pdf"}],
    sat:[{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"}],
  },
  11:{
    sat:[{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"}],
    sun:[{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"}],
    tue:[{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"}],
    wed:[{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"}],
  },
  10:{
    wed:[{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"}],
    tue:[{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"}],
    sun:[{cls:"m ",href:"./X.pdf"},{cls:"m l",href:"Business/Lecture/06_Organizing.pdf"},{cls:"m l",href:"X.pdf"}],
    sat:[{cls:"m l",href:"X.pdf"},{cls:"m l",href:"./Bio/Lecture/07&08_Enzymes.pdf"},{cls:"m l",href:"X.pdf"}],
  },
  9:{
    wed:[{cls:"m l",href:"./Precalculus/Lecture/07_complexnumber.pdf"},{cls:"m ",href:"./X.pdf"}],
    tue:[{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"}],
    sun:[{cls:"m ",href:"./X.pdf"},{cls:"m l",href:"./IS/Lecture/E.-commerce.pdf"},{cls:"m ",href:"./X.pdf"}],
    sat:[{cls:"m ",href:"./X.pdf"},{cls:"m l",href:"./Bio/Lecture/06_Proteins.pdf"},{cls:"m s",href:"./Bio/Section/Carbohydrates.pdf"}],
  },
  8:{
    wed:[{cls:"m l",href:"./Precalculus/Lecture/06_Matrix.pdf"},{cls:"m l",href:"./CCS/Lecture/c_overview-am.pdf"}],
    tue:[{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},"x"],
    sun:[{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"}],
    sat:[{cls:"m ",href:"./X.pdf"},{cls:"m l",href:"./Bio/Lecture/05_A-Transport.pdf"},{cls:"m ",href:"./X.pdf"}],
  },
  7:{
    sat:[{cls:"m ",href:"./X.pdf"},"x","x"],
    sun:["x","x","x"],
    tue:["x","x","x","x"],
    wed:["x",{cls:"m l",href:"./CCS/Lecture/ProblemSolving.pdf"}],
  },
  6:{
    sat:[{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"}],
    sun:[{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"}],
    tue:[{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"}],
    wed:[{cls:"m l",href:"./Precalculus/Lecture/05_Drivatives.pdf"},{cls:"m ",href:"./X.pdf"}],
  },
  5:{
    sat:[{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"}],
    sun:[{cls:"m ",href:"./X.pdf"},{cls:"m l",href:"./Business/Lecture/04_Globl Context.pdf"},{cls:"m ",href:"./X.pdf"}],
    tue:[{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"}],
    wed:[{cls:"m l",href:"./Precalculus/Lecture/04_Exponential.pdf"},{cls:"m ",href:"./X.pdf"}],
  },
  4:{
    sat:[{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"}],
    sun:[{cls:"m ",href:"./X.pdf"},{cls:"m l",href:"./Business/Lecture/03_Ownership.pdf"},{cls:"m ",href:"./X.pdf"}],
    tue:[{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"}],
    wed:[{cls:"m l",href:"./Precalculus/Lecture/03_Differentiation.pdf"},{cls:"m ",href:"./X.pdf"}],
  },
  3:{
    sat:[{cls:"m ",href:"./X.pdf"},{cls:"m l",href:"./Bio/Lecture/02_Basics.pdf"},{cls:"m ",href:"./X.pdf"}],
    sun:[{cls:"m ",href:"./X.pdf"},{cls:"m l",href:"./Business/Lecture/02_Ethics.pdf"},{cls:"m ",href:"./X.pdf"}],
    tue:[{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"}],
    wed:[{cls:"m l",href:"./Precalculus/Lecture/02_differentiation.pdf"},{cls:"m ",href:"./X.pdf"}],
  },
  2:{
    sat:[{cls:"m ",href:"./X.pdf"},{cls:"m l",href:"./Bio/Lecture/01_Introduction.pdf"},{cls:"m ",href:"./X.pdf"}],
    sun:[{cls:"m ",href:"./X.pdf"},{cls:"m l",href:"./Business/Lecture/01_Fundamentals.pdf"},{cls:"m ",href:"./X.pdf"}],
    tue:[{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"}],
    wed:[{cls:"m l",href:"./Precalculus/Lecture/01_Limits.pdf"},{cls:"m ",href:"./X.pdf"}],
  },
  1:{
    sat:[
      [{cls:"m l",href:"./Precalculus/Lecture/Matrix.pdf"},{cls:"m q",href:"./Precalculus/Lecture/Quiz1.pdf"},{cls:"m a",href:"./Precalculus/Lecture/Recap.pdf"}],
      {cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"}],
    sun:[{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"}],
    tue:[{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"}],
    wed:[{cls:"m ",href:"./X.pdf"},{cls:"m ",href:"./X.pdf"}],
  },
},

A: {
  maps: [{ number: 1, image: 'image/A/01.webp', weeks: [1], template: MINIMAL_TEMPLATE }],
  1: { sat: [{cls:"m ",href:"./X.pdf"}] }
},
B: {
  maps: [{ number: 1, image: 'image/B/01.webp', weeks: [1], template: MINIMAL_TEMPLATE }],
  1: { sat: [{cls:"m ",href:"./X.pdf"}] }
},
C: {
  maps: [{ number: 1, image: 'image/C/01.webp', weeks: [1], template: MINIMAL_TEMPLATE }],
  1: { sat: [{cls:"m ",href:"./X.pdf"}] }
},
D: {
  maps: [{ number: 1, image: 'image/D/01.webp', weeks: rng(1, 13), template: MINIMAL_TEMPLATE }],
  1:  { sat: [{cls:"m ",href:"./X.pdf"}] },
  2:  { sat: [{cls:"m ",href:"./X.pdf"}] },
  3:  { sat: [{cls:"m ",href:"./X.pdf"}] },
  4:  { sat: [{cls:"m ",href:"./X.pdf"}] },
  5:  { sat: [{cls:"m ",href:"./X.pdf"}] },
  6:  { sat: [{cls:"m ",href:"./X.pdf"}] },
  7:  { sat: [{cls:"m ",href:"./X.pdf"}] },
  8:  { sat: [{cls:"m ",href:"./X.pdf"}] },
  9:  { sat: [{cls:"m ",href:"./X.pdf"}] },
  10: { sat: [{cls:"m ",href:"./X.pdf"}] },
  11: { sat: [{cls:"m ",href:"./X.pdf"}] },
  12: { sat: [{cls:"m ",href:"./X.pdf"}] },
  13: { sat: [{cls:"m ",href:"./X.pdf"}] },
},
E: {
  maps: [{ number: 1, image: 'image/E/01.webp', weeks: rng(1, 13), template: MINIMAL_TEMPLATE }],
  1:  { sat: [{cls:"m ",href:"./X.pdf"}] },
  2:  { sat: [{cls:"m ",href:"./X.pdf"}] },
  3:  { sat: [{cls:"m ",href:"./X.pdf"}] },
  4:  { sat: [{cls:"m ",href:"./X.pdf"}] },
  5:  { sat: [{cls:"m ",href:"./X.pdf"}] },
  6:  { sat: [{cls:"m ",href:"./X.pdf"}] },
  7:  { sat: [{cls:"m ",href:"./X.pdf"}] },
  8:  { sat: [{cls:"m ",href:"./X.pdf"}] },
  9:  { sat: [{cls:"m ",href:"./X.pdf"}] },
  10: { sat: [{cls:"m ",href:"./X.pdf"}] },
  11: { sat: [{cls:"m ",href:"./X.pdf"}] },
  12: { sat: [{cls:"m ",href:"./X.pdf"}] },
  13: { sat: [{cls:"m ",href:"./X.pdf"}] },
},

};