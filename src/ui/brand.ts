// The letters share a rivet-sized counter and a sloping shoulder.
const letters = {
  B: 'M0 0H48Q65 0 65 17V28Q65 40 54 43Q67 46 67 60V72Q67 90 48 90H0ZM24 18V35H36Q42 35 42 29V24Q42 18 36 18ZM24 53V72H37Q43 72 43 66V59Q43 53 36 53Z',
  R: 'M0 0H48Q67 0 67 18V38Q67 52 55 56L70 90H43L31 60H25V90H0ZM25 19V41H36Q43 41 43 35V25Q43 19 36 19Z',
  A: 'M-3 90 17 0H54L74 90H48L45 75H24L21 90ZM27 56H42L35 19Z',
  I: 'M0 0H26V90H0Z',
  N: 'M0 0H25L46 44V0H69V90H44L23 47V90H0Z',
  O: 'M0 23Q0-1 26-1H45Q70-1 70 23V67Q70 91 45 91H26Q0 91 0 67ZM25 25V65Q25 71 31 71H39Q45 71 45 65V25Q45 19 39 19H31Q25 19 25 25Z',
  T: 'M-1 0H67V21H46V90H20V21H-1Z',
  S: 'M0 19Q0 0 21 0H47Q67 0 67 18V29H43V24Q43 18 37 18H30Q24 18 24 24V27Q24 31 29 33L53 42Q68 47 68 62V71Q68 90 47 90H21Q0 90 0 72V60H24V66Q24 72 30 72H38Q44 72 44 66V64Q44 59 38 57L15 48Q0 42 0 28Z',
}
function line(word: (keyof typeof letters)[], x: number[]) {
  return word.map((l, i) => `<path fill-rule="evenodd" transform="translate(${x[i]} 0)" d="${letters[l]}"/>`).join('')
}
export function wordmark() {
  const brain = line(['B','R','A','I','N'], [0,72,147,223,255])
  const robots = line(['R','O','B','O','T','S'], [0,73,149,221,296,368])
  return `<div class="title-mark">
    <h1 class="sr-only">BRAINROBOTS　凪浦の風待ち杯</h1>
    <svg viewBox="0 0 550 271" class="lettering" aria-hidden="true">
      <defs>
        <g id="brain"><g transform="translate(98 22) scale(1.12 1.03)">${brain}</g>
          <path d="M26 42H92V55H34ZM42 64H92V77H50ZM58 86H92V99H66Z"/>
          <path d="M467 42H525L514 55H467ZM467 64H507L496 77H467ZM467 86H489L478 99H467Z"/>
        </g>
        <g id="robots" transform="translate(53 119)">${robots}</g>
        <g id="brand-base"><use href="#brain"/><use href="#robots"/></g>
      </defs>
      <g transform="translate(21 -2) skewX(-10)" stroke-linejoin="round">
        <g transform="translate(0 7)" stroke="#fff5d8" stroke-width="22"><use href="#brand-base"/></g>
        <use href="#brand-base" stroke="#fff5d8" stroke-width="22"/>
        <use href="#brand-base" transform="translate(0 7)" fill="#173845" stroke="#173845" stroke-width="14"/>
        <use href="#brand-base" fill="#173845" stroke="#173845" stroke-width="13"/>
        <use href="#brain" fill="#fff4d9"/>
        <use href="#robots" fill="#f15a36"/>
        <path d="M102 235H443L430 266H117Z" fill="#173845" stroke="#fff6da" stroke-width="7"/>
        <path d="M108 228H437L427 266H119Z" fill="#173845"/>
        <path d="m132 241 6 6-6 6-6-6zm276 0 6 6-6 6-6-6z" fill="#ffc44b"/>
      </g>
      <text x="249" y="255" text-anchor="middle" font-family="var(--jp)" font-weight="900" font-size="24" letter-spacing="7" fill="#fff2cd">凪浦の風待ち杯</text>
    </svg>
  </div>`
}
