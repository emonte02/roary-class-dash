// Each fact comes from a page of FIU. Do not add one without a source.
export const facts = [
  // president.fiu.edu/about/past-presidents
  'FIU opened in September 1972 with 5,667 students. It was the largest first-year enrollment in U.S. higher education history.',
  'This campus was once an airport. FIU was built on the site of the old Tamiami Airport.',
  'FIU’s first building was the airport’s control tower. It still stands on campus, and its nickname is the Ivory Tower.',
  // carta.fiu.edu/theatre/discover/facilities
  'Primera Casa, Deuxième Maison and Viertes Haus mean first, second and fourth house in Spanish, French and German.',
  // ihrc.fiu.edu, news.fiu.edu/2026/the-future-of-resilient-communities.html
  'FIU’s Wall of Wind can create the winds of a Category 5 hurricane, more than 157 mph.',
  'The Wall of Wind has 12 fans with a total of 8,400 horsepower. Each one is six feet wide.',
  // environment.fiu.edu/aquarius
  'FIU runs Aquarius, an undersea research lab about 60 feet below the surface in the Florida Keys.',
  // sustainability.fiu.edu/nature-ecosystems
  'The FIU Nature Preserve started in 1978. It has pine rocklands, hardwood hammocks and freshwater wetlands.',
  // news.fiu.edu/2018/hey-fiu-are-you-ready-to-bring-back-the-sunblazer
  'Before the Panthers, FIU’s mascot was the Sunblazer. It retired in 1987.',
  // www.fiu.edu/locations/mmc
  'The Modesto A. Maidique Campus covers 342 acres. That is a lot of ground for one shuttle.',
  // frost.fiu.edu/about
  'Architect Yann Weymouth designed the Frost Art Museum. He was also chief of design for the Grand Louvre project in Paris.',
  'The Frost Art Museum is the Smithsonian Affiliate in Miami. Its home on campus opened in 2008.',
]

export function shuffled(list) {
  const cards = [...list]
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[cards[i], cards[j]] = [cards[j], cards[i]]
  }
  return cards
}

export const loadingHTML =
  '<div class="ride" aria-hidden="true"><i></i><img src="' +
  import.meta.env?.BASE_URL +
  'roary-shuttle.webp" alt=""></div>' +
  '<div class="trip" role="progressbar" aria-label="Loading the campus" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div>' +
  '<div class="tripText"><span></span><b>0%</b></div>' +
  '<div class="fact"><b>Did you know?</b><p></p></div>'

const READ = 6000

// Shows the progress and a new fact every six seconds. `stop` ends both.
export function loadingScreen(root) {
  const find = (selector) => root.querySelector(selector)
  const trip = find('.trip'),
    fact = find('.fact p'),
    cards = shuffled(facts)
  let shown = 0,
    card = 0
  const next = () => {
    fact.textContent = cards[card++ % cards.length]
    fact.getAnimations?.().forEach((a) => a.cancel())
    fact.animate?.([{ opacity: 0 }, { opacity: 1 }], 300)
  }
  next()
  const timer = setInterval(next, READ)
  return {
    // The bar never goes back.
    progress(share, text) {
      shown = Math.max(shown, Math.min(1, share))
      const percent = Math.round(shown * 100)
      trip.style.setProperty('--done', shown)
      trip.setAttribute('aria-valuenow', percent)
      find('.tripText b').textContent = percent + '%'
      if (text) find('.tripText span').textContent = text
    },
    stop: () => clearInterval(timer),
  }
}
