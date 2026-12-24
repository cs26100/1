export const WEEK_SPACING = 1024;
export const GROUP_ACCESS = {
A:["707AECFC"],
B:["707AECFC"],
C:["707AECFC"],
};
const rng = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const F_MAP1_TEMPLATE = {sat: { transform:"translate(0,277)", slots:[{x:827,y:0,w:125,h:415},{x:680,y:0,w:145,h:415},{x:535,y:0,w:145,h:415}]},sun: { transform:"translate(0,695)", slots:[{x:408,y:0,w:126,h:585.5},{x:148,y:0,w:258,h:585.5},{x:0,y:0,w:147,h:585.5}]},tue: { transform:"translate(0,1352)", slots:[{x:827,y:0,w:125,h:471},{x:534,y:0,w:145,h:471},{x:409,y:0,w:125,h:471},{x:148,y:0,w:254,h:471}]},wed: { transform:"translate(0,1828)", slots:[{x:829,y:0,w:123,h:417},{x:680,y:0,w:149,h:417}]}};
const F_MAP2_TEMPLATE = {sat: { transform:"translate(0,277)", slots:[{x:827,y:0,w:125,h:415},{x:680,y:0,w:145,h:415},{x:535,y:0,w:145,h:415}]},sun: { transform:"translate(0,695)", slots:[{x:408,y:0,w:126,h:585.5},{x:148,y:0,w:258,h:585.5},{x:0,y:0,w:147,h:585.5}]},tue: { transform:"translate(0,1352)", slots:[{x:680,y:0,w:149,h:471},{x:534,y:0,w:145,h:471},{x:409,y:0,w:125,h:471},{x:148,y:0,w:254,h:471}]},wed: { transform:"translate(0,1828)", slots:[{x:829,y:0,w:123,h:417},{x:680,y:0,w:149,h:417}]}};
const MINIMAL_TEMPLATE = {sat: { transform:"translate(0,1024)", slots:[{x:1023,y:2453,w:1,h:1}] }};
export const GROUP_DATA = {
F: {
maps: [
{number: 1,image: 'image/F/01.webp',weeks: rng(1,11),template: F_MAP1_TEMPLATE},
{number: 2,image: 'image/F/02.webp',weeks: rng(12, 15),template: F_MAP2_TEMPLATE}
],
15:{
sat:["","","x"],
sun:["x"],
tue:["x","x"],
},14:{
wed:["x",{cls:"m l",href:"./Computing/Lecture/12_Function.pdf"}],
tue:["x","x","o","o"],
sun:["x","x","x"],
sat:["o","x",{cls:"m l",href:"./Biochemistry/Lecture/12_Genetic code.pdf"}],
},13:{
tue:[{cls:"m s",href:"./Precalculus/Lecture/08_The binomial theorem.pdf"},"x",{cls:"m s",href:"./X.pdf"},"x"],
sun:["o",{cls:"m l",href:"./Business/Lecture/09_Leader ship and Decision Making.pdf"},"x"],
sat:["o","x","x"],
},
12:{
wed:[{cls:"m l",href:"./Precalculus/Lecture/08_The binomial theorem.pdf"},"o"],
sun:["x","x","o"],
sat:["o","o","o"],
},
11:{
sat:["o","o","o"],
sun:["o","o","o"],
tue:["o","o","o","o"],
wed:["o","o"],
},
10:{
wed:["o","o"],
tue:["o","o","o","o"],
sun:["o",{cls:"m l",href:"Business/Lecture/06_Organizing.pdf"},{cls:"m l",href:"X.pdf"}],
sat:[{cls:"m l",href:"X.pdf"},{cls:"m l",href:"./Biochemistry/Lecture/07&08_Enzymes.pdf"},{cls:"m l",href:"X.pdf"}],
},
9:{
wed:[{cls:"m l",href:"./Precalculus/Lecture/07_complexnumber.pdf"},"o"],
tue:["o","o","o","o"],
sun:["o",{cls:"m l",href:"./IS/Lecture/E.-commerce.pdf"},"o"],
sat:["o",{cls:"m l",href:"./Biochemistry/Lecture/06_Proteins.pdf"},{cls:"m s",href:"./Biochemistry/Section/Carbohydrates.pdf"}],
},
8:{
wed:[{cls:"m l",href:"./Precalculus/Lecture/06_Matrix.pdf"},{cls:"m l",href:"./Computing/Lecture/c_overview-am.pdf"}],
tue:["o","o","o","x"],
sun:["o","o","o"],
sat:["o",{cls:"m l",href:"./Biochemistry/Lecture/05_A-Transport.pdf"},"o"],
},
7:{
sat:["o","x","x"],
sun:["x","x","x"],
tue:["x","x","x","x"],
wed:["x",{cls:"m l",href:"./Computing/Lecture/ProblemSolving.pdf"}],
},
6:{
sat:["o","o","o"],
sun:["o","o","o"],
tue:["o","o","o","o"],
wed:[{cls:"m l",href:"./Precalculus/Lecture/05_Drivatives.pdf"},"o"],
},
5:{
sat:["o","o","o"],
sun:["o",{cls:"m l",href:"./Business/Lecture/04_Globl Context.pdf"},"o"],
tue:["o","o","o","o"],
wed:[{cls:"m l",href:"./Precalculus/Lecture/04_Exponential.pdf"},"o"],
},
4:{
sat:["o","o","o"],
sun:["o",{cls:"m l",href:"./Business/Lecture/03_Ownership.pdf"},"o"],
tue:["o","o","o","o"],
wed:[{cls:"m l",href:"./Precalculus/Lecture/03_Differentiation.pdf"},"o"],
},
3:{
sat:["o",{cls:"m l",href:"./Biochemistry/Lecture/02_Basics.pdf"},"o"],
sun:["o",{cls:"m l",href:"./Business/Lecture/02_Ethics.pdf"},"o"],
tue:["o","o","o","o"],
wed:[{cls:"m l",href:"./Precalculus/Lecture/02_differentiation.pdf"},"o"],
},
2:{
sat:["o",{cls:"m l",href:"./Biochemistry/Lecture/01_Introduction.pdf"},"o"],
sun:["o",{cls:"m l",href:"./Business/Lecture/01_Fundamentals.pdf"},"o"],
tue:["o","o","o","o"],
wed:[{cls:"m l",href:"./Precalculus/Lecture/01_Limits.pdf"},"o"],
},
1:{
sat:[
[{cls:"m l",href:"./Precalculus/Lecture/Matrix.pdf"},{cls:"m q",href:"./Precalculus/Lecture/Quiz1.pdf"},{cls:"m a",href:"./Precalculus/Lecture/Recap.pdf"}],
"o","o"],
sun:["o","o","o"],
tue:["o","o","o","o"],
wed:["o","o"],
},
},

A: {
maps: [{ number: 1, image: 'image/A/01.webp', weeks: [1], template: MINIMAL_TEMPLATE }],
1: { sat: ["o"] }
},
B: {
maps: [{ number: 1, image: 'image/B/01.webp', weeks: [1], template: MINIMAL_TEMPLATE }],
1: { sat: ["o"] }
},
C: {
maps: [{ number: 1, image: 'image/C/01.webp', weeks: [1], template: MINIMAL_TEMPLATE }],
1: { sat: ["o"] }
},
D: {
maps: [{ number: 1, image: 'image/D/01.webp', weeks: rng(1, 13), template: MINIMAL_TEMPLATE }],
1:{ sat: ["o"] },
2:{ sat: ["o"] },
3:{ sat: ["o"] },
4:{ sat: ["o"] },
5:{ sat: ["o"] },
6:{ sat: ["o"] },
7:{ sat: ["o"] },
8:{ sat: ["o"] },
9:{ sat: ["o"] },
10: { sat: ["o"] },
11: { sat: ["o"] },
12: { sat: ["o"] },
13: { sat: ["o"] },
},
E: {
maps: [{ number: 1, image: 'image/E/01.webp', weeks: rng(1, 13), template: MINIMAL_TEMPLATE }],
1:{ sat: ["o"] },
2:{ sat: ["o"] },
3:{ sat: ["o"] },
4:{ sat: ["o"] },
5:{ sat: ["o"] },
6:{ sat: ["o"] },
7:{ sat: ["o"] },
8:{ sat: ["o"] },
9:{ sat: ["o"] },
10: { sat: ["o"] },
11: { sat: ["o"] },
12: { sat: ["o"] },
13: { sat: ["o"] },
},

};