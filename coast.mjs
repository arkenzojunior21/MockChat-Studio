// The same vector panorama is cropped differently in the catalog and account layouts.
export function coast() {
  let seed = 73;
  const rand = n => ((seed = seed*16807%2147483647)/2147483647)*n;
  const repeat = (n,draw) => Array.from({length:n},(_,i)=>draw(i)).join('');
  const shape = (fill,d) => '<path fill="#'+fill+'" d="'+d+'"/>';
  const group = (x,y,k,svg) => '<g transform="translate('+x+' '+y+') scale('+k+')">'+svg+'</g>';
  const tree = (x,y,k) => group(x,y,k,shape('11464b','M-1 1L-2 -9Q-14 -8 -9 -31L-5 -52L-2 -58L0 -74Q6 -56 7 -34Q13 -9 2 -8L2 1Z')+
    shape('297466','M-9 -12L-6 -38L-1 -65L-2 -34L-5 -31L-4 -24Z'));
  const house = (x,y,k) => {
    const wall=['ffe5bb','fff3d9','ffa777','ffc582','fff4d9'][Math.floor(rand(5))];
    return group(x,y,k,shape('a65c49','M0 0V-32L40 -36L56 -31V6Z')+
      shape(wall,'M0 0V-34H39V3Z')+shape('f56d3b','M-5 -33L5 -43H43L53 -33Z')+
      shape('bb4736','M38 -33L43 -43L59 -32Z')+shape('ffedcb','M9 -39V-50H14V-39Z')+
      repeat(6,i=>group(4+i%3*12,i<3?-28:-13,1,shape('234a56','M1 0H6V9H1Z')+shape('508d82','M-2 0H0V9H-2ZM7 0H9V9H7Z'))));
  };
  const boat = (x,y,k) => group(x,y,k,shape('fffaf0','M0 -3L-1 -42L-18 -3ZM2 -3L2 -33L14 -4Z')+shape('153c55','M-21 0H18L12 5H-14Z')+shape('9cfff7','M-19 7H28L-5 9Z'));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1260" height="340" viewBox="0 0 1260 340" preserveAspectRatio="none">
  <defs>
  <linearGradient id="air" x2=".08" y2="1"><stop stop-color="#85c9ff"/><stop offset=".64" stop-color="#fce8c3"/></linearGradient>
  <linearGradient id="mist"><stop stop-color="#e4f3ff"/><stop offset=".53" stop-color="#d7f1ff" stop-opacity="0"/></linearGradient>
  <linearGradient id="sea" x2="0" y2="1"><stop stop-color="#508ecc"/><stop offset="1" stop-color="#17b9c4"/></linearGradient>
  <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".54" numOctaves="3" stitchTiles="stitch"/></filter>
  </defs>
  <path fill="url(#air)" d="M0 0H1260V340H0Z"/>
  <circle cx="988" cy="114" r="77" fill="#fff7cd"/>
  <g fill="#fff9eb"><path d="M409 95q48-7 71-8q24-26 55-18q9-29 39-32q26-3 46 17q25-8 42 11q43 0 51 14l76 8Z"/><path d="M925 93l121-13q21-31 62-26q22-44 87-46q38 1 65 27v60Z"/><path d="M288 145l123-7q12-16 58-15q20-22 50-7q34 4 45 13l100 9Z"/></g>
  <path fill="#669bd0" d="M0 242L280 194L396 151L462 176L533 163L575 178L646 170L717 192L773 173L836 175L941 135L988 160L1068 129L1260 190V246H0Z"/>
  <path fill="#3875ae" d="M0 225L308 188L406 215L535 197L601 211L708 202L761 215L827 201L908 195L967 167L1022 176L1110 143L1260 184V236H0Z"/>
  <path fill="url(#sea)" d="M0 226H1260V340H0Z"/>
  ${repeat(210,()=>shape(rand(1)>.55?'a0ece6':'68cadd','M'+Math.floor(rand(1120))+' '+Math.floor(227+rand(114))+'h'+(3+Math.floor(rand(45)))+'l-9 1z'))}
  ${boat(595,269,.84)+boat(679,242,.34)+boat(477,308,.44)+boat(846,295,1.22)}
  <path fill="#1e6170" d="M906 252L987 219L1031 160L1125 129L1172 75L1260 44V340L1124 313L1055 270Z"/>
  <path fill="#d67c58" d="M943 249L1034 209L1131 190L1260 129V340L1095 298L1056 262Z"/>
  ${repeat(34,i=>tree(970+i*10,248-i*4, .4+rand(1.05)))}
  ${repeat(27,i=>{const x=976+i%9*32;return house(x,242-(x-976)*.43+Math.floor(i/9)*40-rand(21),.54+rand(.44))})}
  <path fill="#19494d" d="M835 340Q880 302 943 301L1021 251L1101 274L1260 198V340Z"/>
  ${repeat(17,i=>tree(910+i*23,340-rand(30),.6+rand(1.45)))}
  ${house(1014,343,1.6)+house(1110,317,1.4)+tree(1105,333,1.96)+tree(1216,343,3.2)}
  <path fill="#123747" d="M0 243L50 231L138 267L212 270L388 340H0ZM1057 340L1260 281V340Z"/>
  <path fill="url(#mist)" d="M0 0H1260V340H0Z"/>
  <g fill="none" stroke="#203e60" stroke-width="2.2" stroke-linecap="round"><path d="M487 63q10-2 16 6q3-10 14-12M542 91q6-2 11 4q3-7 10-9M539 41q6-1 10 5q4-7 11-8"/></g>
  <path filter="url(#grain)" opacity=".105" d="M0 0H1260V340H0Z"/></svg>`;
}
