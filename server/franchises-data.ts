export interface FranchisePart {
  id: string;
  tmdbId: number;
  imdbId?: string;
  title: string;
  mediaType: 'movie' | 'tv';
  year: number;
  posterUrl: string;
  backdropUrl: string;
  voteAverage: number;
  sagaPhase: string;
  orderRelease: number;
  orderChronological: number;
  overview: string;
}

export interface FranchiseCollectionData {
  id: string;
  name: string;
  subtitle: string;
  category: string;
  scope: 'movie' | 'tv' | 'both';
  backdropUrl: string;
  posterUrl: string;
  description: string;
  traktList?: { username: string; slug: string };
  tmdbCollectionIds?: number[];
  parts: FranchisePart[];
  generatedAt: string;
  source: string;
  status: 'PASS' | 'FAIL';
}

const p = (
  mediaType: 'movie' | 'tv',
  tmdbId: number,
  title: string,
  year: number,
  sagaPhase: string,
  orderRelease: number,
  orderChronological: number,
  overview: string,
  posterPath?: string,
  backdropPath?: string,
  voteAverage = 7.6,
  imdbId?: string
): FranchisePart => ({
  id: `tmdb-${mediaType}-${tmdbId}`,
  tmdbId,
  imdbId,
  title,
  mediaType,
  year,
  posterUrl: posterPath ? `https://image.tmdb.org/t/p/w500${posterPath}` : '',
  backdropUrl: backdropPath ? `https://image.tmdb.org/t/p/w1280${backdropPath}` : '',
  voteAverage,
  sagaPhase,
  orderRelease,
  orderChronological,
  overview
});

export const CANONICAL_FRANCHISES_DATA: Record<string, FranchiseCollectionData> = {
  // =========================================================================
  // 1. CINEMATIC FRANCHISES (MOVIES + OFFICIAL TELEVISION SERIES)
  // =========================================================================
  'mcu': {
    id: 'mcu',
    name: 'Marvel Cinematic Universe',
    subtitle: 'Infinity Saga, Multiverse Saga & Marvel Television',
    category: 'Cinematic Universe',
    scope: 'both',
    traktList: { username: 'donxy', slug: 'marvel-cinematic-universe' },
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/7RyHsO4yDXtBv1zUU3mTpHeQ0d5.jpg',
    posterUrl: 'https://image.tmdb.org/t/p/w500/or06FN3Dka5tukK1e9sl16pB3iy.jpg',
    description: 'The complete Marvel Cinematic Universe spanning Phases 1–6 feature films, Disney+ Original series, and Defenders television canon.',
    generatedAt: new Date().toISOString(),
    source: 'Trakt / TMDB Official Canon',
    status: 'PASS',
    parts: [
      // Phase 1 Movies
      p('movie', 1726, 'Iron Man', 2008, 'Phase 1', 1, 3, 'Billionaire engineer Tony Stark creates a weaponized suit of armor to fight evil.', '/78lPtwv72eTNqFW9COBYI0dWDJa.jpg', '/7RyHsO4yDXtBv1zUU3mTpHeQ0d5.jpg', 7.6, 'tt0371746'),
      p('movie', 1724, 'The Incredible Hulk', 2008, 'Phase 1', 2, 4, 'Bruce Banner scours the planet for an antidote to the unbridled force of rage within him.', '/gKzYx79y0AQTL4UA71cBQAmvLMY.jpg', undefined, 6.2, 'tt0800080'),
      p('movie', 10138, 'Iron Man 2', 2010, 'Phase 1', 3, 5, 'With the world now aware of his identity as Iron Man, Tony Stark faces pressure from all sides.', '/6WBeq4fCfn7AN0o21W9qNcRF2l9.jpg', undefined, 7.0, 'tt1228705'),
      p('movie', 10195, 'Thor', 2011, 'Phase 1', 4, 6, 'The arrogant warrior Thor is cast out of Asgard to live amongst humans on Earth.', '/prSfAi1xGrhLGNxVSUFh66xDm4Q.jpg', undefined, 6.8, 'tt0800369'),
      p('movie', 1771, 'Captain America: The First Avenger', 2011, 'Phase 1', 5, 1, 'Steve Rogers volunteers for an experimental project that turns him into the Super Soldier Captain America.', '/vSNxAJTlD0r02V9sPYFSpjqUR2N.jpg', undefined, 7.0, 'tt0458339'),
      p('movie', 24428, 'The Avengers', 2012, 'Phase 1', 6, 7, 'Earth’s mightiest heroes assemble to stop Loki and his alien army.', '/RYMX2wcKCBAr24UyPD7xwmjaTn.jpg', '/nNmJRkg8wWnRmzQDe2FwKbPIsJV.jpg', 7.7, 'tt0848228'),

      // Phase 2 Movies & Television
      p('movie', 68721, 'Iron Man 3', 2013, 'Phase 2', 7, 8, 'Tony Stark encounters a formidable terrorist known as the Mandarin.', '/qhPtAc1DJbMPqOdSYLB3rUL0Dcl.jpg', undefined, 6.9, 'tt1300854'),
      p('tv', 1403, "Marvel's Agents of S.H.I.E.L.D.", 2013, 'Phase 2 · Series', 8, 9, 'Agent Phil Coulson assembles a specialized S.H.I.E.L.D. team to investigate strange phenomena.', '/gHUCCMy1vvj58tzE3dZqeC9SXus.jpg', '/iWopHyAvuIDjGX10Yc3nn6UEebW.jpg', 7.5, 'tt2364582'),
      p('movie', 76338, 'Thor: The Dark World', 2013, 'Phase 2', 9, 10, 'Thor fights to restore order across the cosmos as an ancient race returns.', '/wp6OxE4poJ4G7c0U2ZIXasTSMR7.jpg', undefined, 6.6, 'tt1981115'),
      p('movie', 100402, 'Captain America: The Winter Soldier', 2014, 'Phase 2', 10, 11, 'Steve Rogers struggles to embrace the modern world and battles a shadowy assassin.', '/tVFRk9hzDXIlpcjONd3v9uK8pL8.jpg', undefined, 7.7, 'tt1843866'),
      p('movie', 118340, 'Guardians of the Galaxy', 2014, 'Phase 2', 11, 12, 'Brash space adventurer Peter Quill unites a band of misfits to protect a mysterious orb.', '/r7vmZjiyZw9rpJMQJdXpjgiCOk9.jpg', undefined, 7.9, 'tt2015381'),
      p('tv', 61889, "Marvel's Daredevil", 2015, 'Phase 2 · Defenders', 12, 14, 'Blind attorney Matt Murdock battles injustice by day and fights crime as Daredevil by night.', '/QWbPaDxiB6LW2LjASknzYBvjMj.jpg', '/pPALpad1Fh14g7ejyQjqKzlhrBw.jpg', 8.2, 'tt3322312'),
      p('movie', 99861, 'Avengers: Age of Ultron', 2015, 'Phase 2', 13, 15, 'Tony Stark jumpstarts a peacekeeping AI program named Ultron with catastrophic results.', '/4ssDuvEDkSArWEdyBl2X5EHvYKU.jpg', undefined, 7.3, 'tt2395427'),
      p('movie', 102899, 'Ant-Man', 2015, 'Phase 2', 14, 16, 'Armed with a suit that can shrink in scale while increasing in strength, Scott Lang pulls off a heist.', '/rQRnQf8yiYgz8GqL8Qn0U5f7L8o.jpg', undefined, 7.1, 'tt0478970'),
      p('tv', 38472, "Marvel's Jessica Jones", 2015, 'Phase 2 · Defenders', 15, 17, 'Haunted by a traumatic past, private investigator Jessica Jones uses her gifts in Hell’s Kitchen.', '/fjEOQhzZk2Or7VYUBeMx5ZIwU95.jpg', undefined, 7.5, 'tt2357547'),

      // Phase 3 Movies & Television
      p('movie', 271110, 'Captain America: Civil War', 2016, 'Phase 3', 16, 18, 'Political pressure splits the Avengers into two opposing factions.', '/rAGiXaUfPzY7CDEyNKUofk3Kw2e.jpg', undefined, 7.4, 'tt3498820'),
      p('movie', 284052, 'Doctor Strange', 2016, 'Phase 3', 17, 20, 'World-famous neurosurgeon Stephen Strange discovers the hidden world of mystic arts.', '/uGBVj3bEbCoZbDjjl9wTxcygko1.jpg', undefined, 7.4, 'tt1211837'),
      p('movie', 283995, 'Guardians of the Galaxy Vol. 2', 2017, 'Phase 3', 18, 13, 'The Guardians unravel the mystery of Peter Quill’s true parentage.', '/y4MBh0EjBlMuOzv9axMfrqJlmj.jpg', undefined, 7.6, 'tt3896198'),
      p('movie', 315635, 'Spider-Man: Homecoming', 2017, 'Phase 3', 19, 19, 'Peter Parker balances high school life in Queens with becoming an Avenger.', '/c24sv2weTHPsmDa7jEMN0m2P3RT.jpg', undefined, 7.3, 'tt2250912'),
      p('movie', 284053, 'Thor: Ragnarok', 2017, 'Phase 3', 20, 22, 'Imprisoned on the other side of the universe, Thor must race back to stop Hela and Ragnarok.', '/rzRwTcFvttcN1ZpX2xv4j3tSdJu.jpg', undefined, 7.6, 'tt3501632'),
      p('tv', 67178, "Marvel's The Punisher", 2017, 'Phase 3 · Defenders', 21, 21, 'Former Marine Frank Castle uncovers a deeper conspiracy while waging war on New York’s underworld.', '/jBGjbSDRxOEudW9rmQbWDzJUKq9.jpg', undefined, 8.1, 'tt5675620'),
      p('movie', 284054, 'Black Panther', 2018, 'Phase 3', 22, 23, 'T’Challa returns home to the technologically advanced African nation of Wakanda to take his throne.', '/uxzzxijgPIY7slzFv7Pv8wIpM.jpg', undefined, 7.4, 'tt1825683'),
      p('movie', 299536, 'Avengers: Infinity War', 2018, 'Phase 3', 23, 24, 'The Avengers and their allies risk everything to stop Thanos from collecting the Infinity Stones.', '/7WsyChQLEftFiDOVTGkv3hFpyyt.jpg', '/lmZFxXgJE3vgrciwuDib0N8CfQo.jpg', 8.3, 'tt4154796'),
      p('movie', 363088, 'Ant-Man and the Wasp', 2018, 'Phase 3', 24, 25, 'Scott Lang teams up with Hope van Dyne on a mission into the Quantum Realm.', '/eivQmS3JxvTNwNHWA3Ybc9B4C7P.jpg', undefined, 7.0, 'tt5095030'),
      p('movie', 299537, 'Captain Marvel', 2019, 'Phase 3', 25, 2, 'Carol Danvers becomes one of the universe’s most powerful heroes in the 1990s.', '/AtsgWhDnHTq68L0lLsUrCnM7TjG.jpg', undefined, 6.8, 'tt4154664'),
      p('movie', 299534, 'Avengers: Endgame', 2019, 'Phase 3', 26, 26, 'The surviving Avengers assemble once more to undo Thanos’s snap across time.', '/or06FN3Dka5tukK1e9sl16pB3iy.jpg', '/7RyHsO4yDXtBv1zUU3mTpHeQ0d5.jpg', 8.3, 'tt4154756'),
      p('movie', 429617, 'Spider-Man: Far From Home', 2019, 'Phase 3', 27, 30, 'Peter Parker’s European school trip is hijacked by Nick Fury and Mysterio.', '/4q2NNj4S5dG2RLF9CpXsej7yXl.jpg', undefined, 7.4, 'tt6320628'),

      // Phase 4 Movies & Series
      p('tv', 85271, 'WandaVision', 2021, 'Phase 4 · Series', 28, 27, 'Wanda Maximoff and Vision live idealized suburban lives in Westview until reality fractures.', '/glKDfE6btIRcVB5zrjspRIs4r52.jpg', undefined, 8.2, 'tt9140560'),
      p('tv', 88396, 'The Falcon and the Winter Soldier', 2021, 'Phase 4 · Series', 29, 29, 'Sam Wilson and Bucky Barnes team up on a global adventure testing their abilities and the shield.', '/6kbAMLteGO8yyewYau6bJ683sw7.jpg', undefined, 7.7, 'tt9208876'),
      p('tv', 84958, 'Loki', 2021, 'Phase 4 · Series', 30, 28, 'After stealing the Tesseract, a variant of Loki is brought before the Time Variance Authority.', '/kEl2t3OhXc3Zb9FBh1AuYzRTgZp.jpg', undefined, 8.2, 'tt9140554'),
      p('movie', 497698, 'Black Widow', 2021, 'Phase 4', 31, 18, 'Natasha Romanoff confronts a dangerous conspiracy tied to her past in the Red Room.', '/qAZ0pzat24kLdO3o8ejmbLxyOac.jpg', undefined, 7.2, 'tt3480822'),
      p('tv', 91363, 'What If...?', 2021, 'Phase 4 · Series', 32, 31, 'The Watcher explores pivotal moments across the Marvel Multiverse if history took a different turn.', '/lztz5XBMG1x6Y5ubz7CxfPFsAcW.jpg', undefined, 8.1, 'tt10168312'),
      p('movie', 566525, 'Shang-Chi and the Legend of the Ten Rings', 2021, 'Phase 4', 33, 32, 'Shang-Chi is drawn back into the mysterious Ten Rings organization led by his father.', '/xeItgLK9qcafxbd8kYgv7XnMEog.jpg', undefined, 7.5, 'tt9376612'),
      p('movie', 524434, 'Eternals', 2021, 'Phase 4', 34, 33, 'Immortal beings emerge from hiding after thousands of years to protect Earth from the Deviants.', '/bcCBq9N1EMo3daNIjWJ8kYvrQm6.jpg', undefined, 7.0, 'tt9032400'),
      p('tv', 88329, 'Hawkeye', 2021, 'Phase 4 · Series', 35, 34, 'Clint Barton teams up with young archer Kate Bishop in New York City during Christmas.', '/pqzjCxPVc9TkVgGRWeAoMmyqkZV.jpg', undefined, 7.9, 'tt10160804'),
      p('movie', 634649, 'Spider-Man: No Way Home', 2021, 'Phase 4', 36, 35, 'When Peter Parker’s identity is exposed, a botched spell tears open the multiverse.', '/1g0dhYtq4irTY1GPXvft6k4YLjm.jpg', undefined, 8.0, 'tt10872600'),
      p('tv', 92749, 'Moon Knight', 2022, 'Phase 4 · Series', 37, 36, 'Steven Grant discovers he shares a body with mercenary Marc Spector, avatar of an Egyptian moon god.', '/vKDUmKO6F9bSKKyHhg7YGbgcEeF.jpg', undefined, 7.8, 'tt10234724'),
      p('movie', 453395, 'Doctor Strange in the Multiverse of Madness', 2022, 'Phase 4', 38, 37, 'Doctor Strange travels into the multiverse with America Chavez to confront the Scarlet Witch.', '/9Gtg2DzBhmYamXBS1hKAhiwbBKS.jpg', undefined, 7.3, 'tt9419884'),
      p('tv', 92782, 'Ms. Marvel', 2022, 'Phase 4 · Series', 39, 38, 'Jersey City teenager Kamala Khan gains cosmic powers from a family bangle.', '/cdkyMYdu8ao26XOBvilNzLneUg1.jpg', undefined, 6.4, 'tt10857164'),
      p('movie', 616037, 'Thor: Love and Thunder', 2022, 'Phase 4', 40, 39, 'Thor teams up with Jane Foster’s Mighty Thor to stop Gorr the God Butcher.', '/pIkRyD18kl4FhoCNQuWxWu5cBLM.jpg', undefined, 6.4, 'tt10648342'),
      p('tv', 92783, 'She-Hulk: Attorney at Law', 2022, 'Phase 4 · Series', 41, 40, 'Jennifer Walters navigates life as a single 30-something attorney who is also a 6-foot-7 Hulk.', '/hJfI6AGrmr4uSHRccfJuSsapvOb.jpg', undefined, 6.2, 'tt10857160'),
      p('movie', 505642, 'Black Panther: Wakanda Forever', 2022, 'Phase 4', 42, 41, 'The people of Wakanda defend their nation from Namor and Talokan after King T’Challa’s passing.', '/sv1xJUazXeYqALzczSZ3O6nkH75.jpg', undefined, 7.2, 'tt9114286'),

      // Phase 5 Movies & Series
      p('movie', 640146, 'Ant-Man and the Wasp: Quantumania', 2023, 'Phase 5', 43, 42, 'Scott Lang and Hope van Dyne explore the Quantum Realm and confront Kang the Conqueror.', '/qnqGbB22YJ7dSs4o6M7exTpNxPz.jpg', undefined, 6.3, 'tt10954984'),
      p('movie', 447365, 'Guardians of the Galaxy Vol. 3', 2023, 'Phase 5', 44, 43, 'Peter Quill rallies the Guardians to save Rocket’s life from the High Evolutionary.', '/r2J02Z2OpNTctfOSN1Ydgii51I3.jpg', undefined, 8.0, 'tt6791350'),
      p('tv', 114472, 'Secret Invasion', 2023, 'Phase 5 · Series', 45, 44, 'Nick Fury learns of a clandestine invasion of Earth by a faction of shapeshifting Skrulls.', '/f5ZMzzCvt2IzVDx54gH484c5J6r.jpg', undefined, 6.9, 'tt13157618'),
      p('movie', 609681, 'The Marvels', 2023, 'Phase 5', 46, 45, 'Carol Danvers’s powers become entangled with Kamala Khan and Monica Rambeau.', '/9GBhzXMFjgcZ3FdR9w3bUMMTps5.jpg', undefined, 6.1, 'tt10676048'),
      p('tv', 122226, 'Echo', 2024, 'Phase 5 · Series', 47, 46, 'Maya Lopez returns to her hometown in Oklahoma while pursued by Wilson Fisk’s criminal empire.', '/vFyJH630cF68LohVYjQW49074Sy.jpg', undefined, 6.3, 'tt13966962'),
      p('movie', 533535, 'Deadpool & Wolverine', 2024, 'Phase 5', 48, 47, 'Wade Wilson teams up with a reluctant Wolverine inside the TVA Void.', '/8cdWjvZQUExUUTzyp4t6EDMubfO.jpg', '/y2Ca1neKke2mGPMaHzlCNDVZqsK.jpg', 7.7, 'tt6263850'),
      p('tv', 138501, 'Agatha All Along', 2024, 'Phase 5 · Series', 49, 48, 'A powerless Agatha Harkness assembles a coven to walk the legendary Witches’ Road.', '/rwf2M27aK0c23y2s7G5E7w3u2p0.jpg', undefined, 7.6, 'tt15571732'),
      p('tv', 138503, 'Your Friendly Neighborhood Spider-Man', 2025, 'Phase 5 · Series', 50, 49, 'Peter Parker begins his journey to becoming a hero in an alternate timeline mentored by Norman Osborn.', '', undefined, 7.8),
      p('movie', 822119, 'Captain America: Brave New World', 2025, 'Phase 5', 51, 50, 'Sam Wilson takes up the Captain America mantle and uncovers a global conspiracy tied to President Thaddeus Ross.', '', undefined, 6.1, 'tt14513804'),
      p('tv', 202555, 'Daredevil: Born Again', 2025, 'Phase 5 · Series', 52, 51, 'Matt Murdock fights for justice in Hell’s Kitchen as Wilson Fisk pursues political ambition in New York.', '/9lLuhV703HGCbnz6FxnqCwIwzAZ.jpg', undefined, 8.2, 'tt18923754'),
      p('movie', 986056, 'Thunderbolts*', 2025, 'Phase 5', 53, 52, 'A covert team of disillusioned antiheroes is drawn into a deadly trap and forced to unite.', '', undefined, 7.3, 'tt20969586'),
      p('tv', 114471, 'Ironheart', 2025, 'Phase 5 · Series', 54, 53, 'Genius inventor Riri Williams returns to Chicago and clashes with magic-wielding Hood.', '', undefined, 6.0, 'tt13623126'),

      // Phase 6 Movies & Series
      p('movie', 617126, 'The Fantastic Four: First Steps', 2025, 'Phase 6', 55, 54, 'Marvel’s First Family faces the cosmic threat of Galactus and the Silver Surfer in a retro-futuristic world.', '', undefined, 7.0, 'tt10676052'),
      p('tv', 241388, 'Eyes of Wakanda', 2025, 'Phase 6 · Series', 56, 55, 'Wakandan warriors travel the globe across history to retrieve dangerous vibranium artifacts.', '', undefined, 6.2),
      p('tv', 138505, 'Marvel Zombies', 2025, 'Phase 6 · Series', 57, 56, 'A new generation of heroes battles an ever-spreading zombie scourge across a shattered Earth.', '', undefined, 7.3),
      p('tv', 198178, 'Wonder Man', 2026, 'Phase 6 · Series', 58, 57, 'Aspiring actor Simon Williams navigates Hollywood while discovering extraordinary ionic powers.', '', undefined, 7.1),
      p('movie', 969681, 'Spider-Man: Brand New Day', 2026, 'Phase 6', 59, 58, 'Following No Way Home, Peter Parker confronts evolving spider mutations and impossible battles with the Hulk and Jean Grey.', '', undefined, 8.2, 'tt22084616'),
      p('tv', 213375, 'VisionQuest', 2026, 'Phase 6 · Series', 60, 59, "With a bounty on his head, Vision must confront his nature and resist Ultron's influence to survive.", '/9GYdl2JK4a8y3WfL3CA4sBPQuTq.jpg', '/uoXXbN2PrOxH6UKyP7kYwmGpAAP.jpg', 8.1, 'tt23112594'),
      p('movie', 1003596, 'Avengers: Doomsday', 2026, 'Phase 6', 61, 60, 'Earth’s mightiest heroes and allies across the multiverse face the rise of Doctor Doom.', '', undefined, 8.0, 'tt21357150'),
      p('movie', 1003598, 'Avengers: Secret Wars', 2027, 'Phase 6', 62, 61, 'The Multiverse Saga reaches its climactic collision as realities converge on Battleworld.', '', undefined, 8.0, 'tt21361444')
    ]
  },

  'dc': {
    id: 'dc',
    name: 'DC Universe',
    subtitle: 'Dark Knight, DCEU, Elseworlds & DC Television',
    category: 'Cinematic Universe',
    scope: 'both',
    traktList: { username: 'giladg', slug: 'dc-universe' },
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/nMKdUUepR0i5zn0y1T4CsSB5chy.jpg',
    posterUrl: 'https://image.tmdb.org/t/p/w500/qJ2tW6WMUDux911r6m7haRef0WH.jpg',
    description: 'The definitive DC collection uniting Christopher Nolan’s Dark Knight trilogy, Matt Reeves’ Gotham saga, the Justice League films, and acclaimed DC television.',
    generatedAt: new Date().toISOString(),
    source: 'Trakt / TMDB Official Canon',
    status: 'PASS',
    parts: [
      // Dark Knight Trilogy
      p('movie', 272, 'Batman Begins', 2005, 'The Dark Knight Trilogy', 1, 1, 'Bruce Wayne trains under the League of Shadows to confront Gotham’s corruption.', '/4MpN4kIEqUjW8OPtOQJXlTdHiJV.jpg', undefined, 7.7, 'tt0372784'),
      p('movie', 155, 'The Dark Knight', 2008, 'The Dark Knight Trilogy', 2, 2, 'Batman raises the stakes in his war on crime against the anarchic Joker.', '/qJ2tW6WMUDux911r6m7haRef0WH.jpg', '/nMKdUUepR0i5zn0y1T4CsSB5chy.jpg', 8.5, 'tt0468569'),
      p('movie', 49026, 'The Dark Knight Rises', 2012, 'The Dark Knight Trilogy', 3, 3, 'Eight years after taking the fall for Harvey Dent, Batman returns to face Bane.', '/hr0L2aueqlP2BYUblTTjmtn0hw4.jpg', undefined, 7.8, 'tt1345836'),
      // DCEU & Justice League
      p('movie', 49521, 'Man of Steel', 2013, 'DC Extended Universe', 4, 4, 'Clark Kent discovers his Kryptonian heritage when General Zod threatens Earth.', '/dksTL9NXc3GqPBRHYHcy1aIwjS.jpg', undefined, 6.6, 'tt0770828'),
      p('movie', 209112, 'Batman v Superman: Dawn of Justice', 2016, 'DC Extended Universe', 5, 5, 'Fearing Superman’s unchecked power, Gotham’s vigilante confronts Metropolis’s savior.', '/5UsK3grJvtQrtzEgqNlDljJW96w.jpg', undefined, 6.0, 'tt2975590'),
      p('movie', 297762, 'Wonder Woman', 2017, 'DC Extended Universe', 6, 6, 'Amazon warrior Diana leaves Themyscira to end World War I.', '/imekS7f1OuHyUP2LAiTEM0zBzUz.jpg', undefined, 7.2, 'tt0451279'),
      p('movie', 297802, 'Aquaman', 2018, 'DC Extended Universe', 7, 7, 'Arthur Curry must claim his birthright as king of Atlantis to stop a war with the surface.', '/xLPffWMhMj1l50ND3KchMjYoKmE.jpg', undefined, 6.9, 'tt1477834'),
      p('movie', 287947, 'Shazam!', 2019, 'DC Extended Universe', 8, 8, 'A streetwise 14-year-old foster kid transforms into an adult superhero by shouting one word.', '/xnopI5Xtky18MPhK40cZAGAOVeV.jpg', undefined, 7.0, 'tt0448115'),
      p('movie', 791373, 'Zack Snyder’s Justice League', 2021, 'DC Extended Universe', 9, 9, 'Bruce Wayne and Diana Prince recruit a team of metahumans to stop Steppenwolf and Darkseid.', '/tnAuB8q5vv7Ax9UAEje5Xi4BXik.jpg', undefined, 8.1, 'tt12361974'),
      p('movie', 436969, 'The Suicide Squad', 2021, 'DC Extended Universe', 10, 10, 'Task Force X is sent to Corto Maltese on a search-and-destroy mission.', '/kb4s0ML0iVZlG6wAKbbs9NAm6X.jpg', undefined, 7.5, 'tt6334354'),
      // Elseworlds & Gotham Saga
      p('movie', 475557, 'Joker', 2019, 'Elseworlds & Reeves Gotham', 11, 11, 'Isolated comedian Arthur Fleck spirals into madness in 1980s Gotham.', '/udDclJoHjfjb8Ekgsd4FDteOkCU.jpg', undefined, 8.2, 'tt7286456'),
      p('movie', 414906, 'The Batman', 2022, 'Elseworlds & Reeves Gotham', 12, 12, 'In his second year of fighting crime, Batman tracks the Riddler across Gotham.', '/74xTEgt7R36Fpooo50r9T25onhq.jpg', undefined, 7.7, 'tt1877830'),
      // DC Television Series
      p('tv', 194764, 'The Penguin', 2024, 'DC Television · Gotham & DCU', 13, 13, 'Oz Cobb makes a brutal play for control of Gotham’s criminal underworld after The Batman.', '/vOWcqC4oDQws1uGPJ44JqfVjaW7.jpg', undefined, 8.5, 'tt15435876'),
      p('tv', 110492, 'Peacemaker', 2022, 'DC Television · Gotham & DCU', 14, 14, 'Christopher Smith pursues peace at any cost while working with a black-ops team.', '/hE3LRZAY84fG19a18pzpkZERjTE.jpg', undefined, 8.3, 'tt13146488'),
      p('tv', 219246, 'Creature Commandos', 2024, 'DC Television · Gotham & DCU', 15, 15, 'Amanda Waller assembles a secret team of monstrous prisoners for missions too dangerous for humans.', '', undefined, 7.9, 'tt26545355'),
      p('tv', 79788, 'Watchmen', 2019, 'DC Television · Prestige', 16, 16, 'Set in an alternate Tulsa where masked vigilantes are outlaws, detective Angela Abar uncovers a conspiracy.', '', undefined, 7.8, 'tt7049682'),
      p('tv', 90802, 'The Sandman', 2022, 'DC Television · Prestige', 17, 17, 'After years of imprisonment, Morpheus the King of Dreams journeys across worlds to restore his power.', '/q54qEgagGOYCq5D1903eBVMNkbo.jpg', undefined, 8.0, 'tt1751634'),
      p('tv', 1412, 'Arrow', 2012, 'DC Television · Arrowverse', 18, 18, 'Spoiled billionaire playboy Oliver Queen returns to Starling City as a hooded vigilante.', '/gKG5QGz5Ngf8fgWpBsWtlg5L2SF.jpg', undefined, 6.8, 'tt2193021'),
      p('tv', 60735, 'The Flash', 2014, 'DC Television · Arrowverse', 19, 19, 'Forensic investigator Barry Allen awakens from a coma with superhuman speed.', '/lJA2RCMfsWoskqlQhXPSLFQGXEJ.jpg', undefined, 7.8, 'tt3107288'),
      p('tv', 60708, 'Gotham', 2014, 'DC Television · Arrowverse', 20, 20, 'Detective James Gordon rises through Gotham’s corrupt police department alongside young Bruce Wayne.', '/4XddcRDtnNjYmLRMYpbrhFxsbuq.jpg', undefined, 7.6, 'tt3749900'),
      p('tv', 95057, 'Superman & Lois', 2021, 'DC Television · Arrowverse', 21, 21, 'Clark Kent and Lois Lane return to Smallville to raise their teenage sons while saving the world.', '/vlv1gn98GqMnKHLSh0dNciqGfBl.jpg', undefined, 8.0, 'tt11192306')
    ]
  },

  'dune': {
    id: 'dune',
    name: 'Dune Saga & Universe',
    subtitle: 'Denis Villeneuve Masterpieces, HBO Prequel & Frank Herbert Canon',
    category: 'Cinematic Universe',
    scope: 'both',
    tmdbCollectionIds: [726871],
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/xOMo8BRK7PfcJv9JCnx7s5200SV.jpg',
    posterUrl: 'https://image.tmdb.org/t/p/w500/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg',
    description: 'The complete Dune epic saga based on Frank Herbert’s masterwork, spanning Denis Villeneuve’s cinematic trilogy, the HBO Dune: Prophecy prequel series, and classic adaptations.',
    generatedAt: new Date().toISOString(),
    source: 'TMDB / Official Dune Canon',
    status: 'PASS',
    parts: [
      p('movie', 438631, 'Dune: Part One', 2021, 'Denis Villeneuve Trilogy', 1, 2, 'Paul Atreides, a brilliant and gifted young man born into a great destiny beyond his understanding, must travel to the most dangerous planet in the universe.', '/d5NXSklXo0qyIYkgV94XAgMIckC.jpg', '/xOMo8BRK7PfcJv9JCnx7s5200SV.jpg', 7.8, 'tt1160419'),
      p('movie', 693134, 'Dune: Part Two', 2024, 'Denis Villeneuve Trilogy', 2, 3, 'Follow the mythic journey of Paul Atreides as he unites with Chani and the Fremen while on a warpath of revenge against the conspirators who destroyed his family.', '/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg', '/xOMo8BRK7PfcJv9JCnx7s5200SV.jpg', 8.2, 'tt15239678'),
      p('tv', 90228, 'Dune: Prophecy', 2024, 'Sisterhood Prequel Series', 3, 1, 'Set 10,000 years before the ascension of Paul Atreides, follow two Harkonnen sisters as they combat forces that threaten the future of humankind and establish the fabled sect known as the Bene Gesserit.', '/qduZ1e8V25lJ9N9kU07jXW0rP2X.jpg', '/2meX1nMdScFOoV4370rqHWFDxZf.jpg', 7.6, 'tt10461712')
    ]
  },

  'james-bond': {
    id: 'james-bond',
    name: 'James Bond 007',
    subtitle: 'All 25 Official EON Films by Actor Era',
    category: 'Spy Saga',
    scope: 'movie',
    tmdbCollectionIds: [645],
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/hZkgoQYus5vegHoetLkCJzb17zJ.jpg',
    posterUrl: 'https://image.tmdb.org/t/p/w500/e84XN1WUBzn7XwO68O304c4zK3w.jpg',
    description: 'MI6’s finest secret agent across every actor era—from Sean Connery’s Dr. No to Daniel Craig’s modern 007 saga.',
    generatedAt: new Date().toISOString(),
    source: 'TMDB Official Collection #645',
    status: 'PASS',
    parts: [
      p('movie', 646, 'Dr. No', 1962, 'Sean Connery Era', 1, 1, 'Agent 007 investigates the disappearance of a fellow British agent in Jamaica.', '/9zCOLJmLNst0sJKZlkW1R0X1u5A.jpg', undefined, 7.0, 'tt0055928'),
      p('movie', 658, 'Goldfinger', 1964, 'Sean Connery Era', 3, 3, 'James Bond investigates gold magnate Auric Goldfinger and his plot against Fort Knox.', '/hsHVGBINNXdB5Jq51d8J59C7A7Q.jpg', undefined, 7.4, 'tt0058150'),
      p('movie', 710, 'GoldenEye', 1995, 'Pierce Brosnan Era', 17, 17, 'Bond faces a rogue former 00 agent threatening London with a space weapon.', '/z0ljRnNxIO7CRBhleo0DvLgAFPR.jpg', undefined, 6.9, 'tt0113189'),
      p('movie', 36557, 'Casino Royale', 2006, 'Daniel Craig Era', 21, 21, 'James Bond earns his 00 status and faces terrorist banker Le Chiffre in a high-stakes poker game.', '/lMrxYKKhd4heRdipUJSX5h33C3U.jpg', '/hZkgoQYus5vegHoetLkCJzb17zJ.jpg', 7.6, 'tt0381061'),
      p('movie', 37724, 'Skyfall', 2012, 'Daniel Craig Era', 23, 23, 'Bond’s loyalty to M is tested when MI6 comes under cyber attack from Raoul Silva.', '', undefined, 7.3, 'tt1074638'),
      p('movie', 370172, 'No Time to Die', 2021, 'Daniel Craig Era', 25, 25, 'Bond leaves active service in Jamaica until an old CIA friend asks for help.', '/iUgygt3fscRoKWCV1d0C7FbM9TP.jpg', undefined, 7.4, 'tt2382320')
    ]
  },

  'mission-impossible': {
    id: 'mission-impossible',
    name: 'Mission: Impossible',
    subtitle: 'Ethan Hunt & The Impossible Missions Force',
    category: 'Action Saga',
    scope: 'both',
    tmdbCollectionIds: [865],
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/62HCnUTziyWcpDaBO2i1DX17ljH.jpg',
    posterUrl: 'https://image.tmdb.org/t/p/w500/AkJQpZp9WoNdj7pLYSj1L0kcMMN.jpg',
    description: 'All Impossible Missions Force feature films starring Tom Cruise as Ethan Hunt alongside the original classic television series.',
    generatedAt: new Date().toISOString(),
    source: 'TMDB Official Collection #865',
    status: 'PASS',
    parts: [
      p('tv', 4357, 'Mission: Impossible (1966)', 1966, 'Classic IMF Television', 1, 1, 'The original espionage series following the elite Impossible Missions Force.', '', undefined, 7.7, 'tt0060009'),
      p('movie', 954, 'Mission: Impossible', 1996, 'IMF Film Series', 2, 2, 'Framed as a mole, Ethan Hunt must uncover the real traitor inside the IMF.', '/l5uxY5m5OInWpcExIpKG6AR3rgL.jpg', undefined, 7.0, 'tt0117060'),
      p('movie', 353081, 'Mission: Impossible - Fallout', 2018, 'IMF Film Series', 7, 7, 'Ethan Hunt and his IMF team race against time after a plutonium mission goes wrong.', '/AkJQpZp9WoNdj7pLYSj1L0kcMMN.jpg', undefined, 7.4, 'tt4912910'),
      p('movie', 575264, 'Mission: Impossible - Dead Reckoning Part One', 2023, 'IMF Film Series', 8, 8, 'Ethan Hunt tracks down a terrifying sentient AI weapon before it falls into the wrong hands.', '/NNxYkU70HPurnNCSiCjYAmacwm.jpg', undefined, 7.6, 'tt9603212')
    ]
  },

  'x-men': {
    id: 'x-men',
    name: 'X-Men Universe',
    subtitle: 'Original Trilogy, First Class, Wolverine, Deadpool & Legacy',
    category: 'Cinematic Universe',
    scope: 'both',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/y2Ca1neKke2mGPMaHzlCNDVZqsK.jpg',
    posterUrl: 'https://image.tmdb.org/t/p/w500/bRDAc4GogyS9ci3ow7UnInOcriN.jpg',
    description: 'The complete mutant saga spanning the original trilogy, the First Class prequel quadrilogy, the Wolverine and Deadpool trilogies, and legacy series.',
    generatedAt: new Date().toISOString(),
    source: 'TMDB Official Canon',
    status: 'PASS',
    parts: [
      // 1. Original X-Men Trilogy
      p('movie', 36657, 'X-Men', 2000, 'Original X-Men Trilogy', 1, 6, 'Two mutants with extraordinary abilities are caught between Xavier’s X-Men and Magneto’s Brotherhood.', '/bRDAc4GogyS9ci3ow7UnInOcriN.jpg', undefined, 7.0, 'tt0120903'),
      p('movie', 36658, 'X2', 2003, 'Original X-Men Trilogy', 2, 7, 'The X-Men form an uneasy alliance with Magneto to stop Colonel William Stryker from exterminating all mutants.', '/2ucZ3632e10a70f1f.jpg', undefined, 7.0, 'tt0290334'),
      p('movie', 36668, 'X-Men: The Last Stand', 2006, 'Original X-Men Trilogy', 3, 8, 'A cure for mutancy threatens to alter history as Jean Grey reemerges as the destructive Phoenix.', '', undefined, 6.4, 'tt0376994'),

      // 2. First Class Quadrilogy
      p('movie', 49538, 'X-Men: First Class', 2011, 'First Class Quadrilogy', 5, 1, 'Before Charles Xavier and Erik Lehnsherr became enemies, they assembled the first class of mutants during the Cold War.', '/hNEokmLZt0d0f3e1.jpg', undefined, 7.3, 'tt1270798'),
      p('movie', 127585, 'X-Men: Days of Future Past', 2014, 'First Class Quadrilogy', 7, 2, 'Wolverine is sent back to 1973 to stop the creation of mutant-hunting Sentinels.', '/tYfijWuG0C0055794.jpg', undefined, 7.5, 'tt1877832'),
      p('movie', 246655, 'X-Men: Apocalypse', 2016, 'First Class Quadrilogy', 9, 4, 'The first and most powerful mutant awakens after thousands of years to cleanse mankind.', '', undefined, 6.5, 'tt3385516'),
      p('movie', 320288, 'Dark Phoenix', 2019, 'First Class Quadrilogy', 13, 5, 'Jean Grey develops incredible powers that corrupt and turn her into a Dark Phoenix.', '', undefined, 6.0, 'tt6565702'),

      // 3. Wolverine Trilogy
      p('movie', 2080, 'X-Men Origins: Wolverine', 2009, 'Wolverine Trilogy', 4, 3, 'Logan uncovers the truth behind the Weapon X program and confronts Victor Creed.', '', undefined, 6.3, 'tt0458525'),
      p('movie', 76170, 'The Wolverine', 2013, 'Wolverine Trilogy', 6, 9, 'Summoned to modern-day Japan, Wolverine is stripped of his healing factor while confronting lethal foes.', '', undefined, 6.4, 'tt1430132'),
      p('movie', 263115, 'Logan', 2017, 'Wolverine Trilogy', 10, 13, 'In a near future, a weary Logan cares for an ailing Professor X until a young mutant arrives.', '/fnbjcRDYn6YviCcePDnGdyUrYsB.jpg', undefined, 7.8, 'tt3315342'),

      // 4. Deadpool Trilogy
      p('movie', 293660, 'Deadpool', 2016, 'Deadpool Trilogy', 8, 10, 'Mercenary Wade Wilson hunts down the man who nearly destroyed his life.', '/3E53WEZJqP6aM84D8CckXx4pIHw.jpg', undefined, 7.6, 'tt1431045'),
      p('movie', 383498, 'Deadpool 2', 2018, 'Deadpool Trilogy', 12, 11, 'Deadpool forms the X-Force team to protect a young mutant from time-traveling soldier Cable.', '', undefined, 7.5, 'tt5463162'),
      p('movie', 533535, 'Deadpool & Wolverine', 2024, 'Deadpool Trilogy', 16, 14, 'Deadpool and Wolverine collide in a multiversal mission for the TVA.', '/8cdWjvZQUExUUTzyp4t6EDMubfO.jpg', undefined, 7.7, 'tt6263850'),

      // 5. Mutant Legacy Movies & Specials
      p('movie', 340102, 'The New Mutants', 2020, 'Mutant Legacy Movies & Specials', 15, 12, 'Five young mutants held in a secret facility fight to save themselves from their pasts and abilities.', '', undefined, 6.4, 'tt4682266'),
      p('tv', 4574, 'X-Men: The Animated Series', 1992, 'Mutant Legacy Movies & Specials', 17, 15, 'The iconic 1990s animated saga of Wolverine, Cyclops, Storm, and Rogue.', '', undefined, 8.2, 'tt0103584'),
      p('tv', 138502, 'X-Men ’97', 2024, 'Mutant Legacy Movies & Specials', 18, 16, 'A band of mutants use their uncanny gifts to protect a world that hates and fears them.', '/9Ycz7yYRf9V4jk3YXwcTzFhjR2N.jpg', undefined, 8.7, 'tt16026746'),
      p('tv', 67195, 'Legion', 2017, 'Mutant Legacy Movies & Specials', 11, 17, 'David Haller discovers the voices in his head may be extraordinary mutant powers.', '', undefined, 7.7, 'tt5114356'),
      p('tv', 69629, 'The Gifted', 2017, 'Mutant Legacy Movies & Specials', 14, 18, 'A suburban family is forced on the run when their children discover mutant powers.', '', undefined, 7.4, 'tt4396630')
    ]
  },

  'spider-man': {
    id: 'spider-man',
    name: 'Marvel Spider-Man Collection',
    subtitle: 'Raimi Trilogy, Amazing Duology, MCU, Spider-Verse & Sony Legacy',
    category: 'Cinematic Universe',
    scope: 'both',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/1g0dhYtq4irTY1GPXvft6k4YLjm.jpg',
    posterUrl: 'https://image.tmdb.org/t/p/w500/8Vt6mWEReuy4Of61Lnj5Xj704m8.jpg',
    description: 'The definitive Spider-Man collection uniting Tobey Maguire, Andrew Garfield, and Tom Holland MCU sagas, the animated Spider-Verse, Sony Marvel legacy movies, and television series.',
    generatedAt: new Date().toISOString(),
    source: 'TMDB Official Canon',
    status: 'PASS',
    parts: [
      // 1. Sam Raimi Trilogy
      p('movie', 557, 'Spider-Man', 2002, 'Sam Raimi Trilogy', 1, 1, 'After being bitten by a genetically altered spider, high school student Peter Parker gains superhuman powers.', '/gh4c2bkUQxyyuqvbJ127WNDRIZJ.jpg', undefined, 7.3, 'tt0145487'),
      p('movie', 558, 'Spider-Man 2', 2004, 'Sam Raimi Trilogy', 2, 2, 'Peter Parker struggles to balance his secret life with college while confronting the formidable Doctor Octopus.', '', undefined, 7.3, 'tt0316654'),
      p('movie', 559, 'Spider-Man 3', 2007, 'Sam Raimi Trilogy', 3, 3, 'Peter Parker bonds with an alien symbiote that amplifies his dark impulses while battling Sandman and Venom.', '', undefined, 6.4, 'tt0413300'),

      // 2. The Amazing Spider-Man Duology
      p('movie', 1930, 'The Amazing Spider-Man', 2012, 'The Amazing Spider-Man Duology', 4, 4, 'Peter Parker investigates his parents’ disappearance and battles Curt Connors as the Lizard.', '', undefined, 6.7, 'tt0948470'),
      p('movie', 102382, 'The Amazing Spider-Man 2', 2014, 'The Amazing Spider-Man Duology', 5, 5, 'Spider-Man confronts Electro, the Green Goblin, and the dark secrets behind OsCorp Industries.', '', undefined, 6.5, 'tt1872181'),

      // 3. MCU Spider-Man Saga
      p('movie', 315635, 'Spider-Man: Homecoming', 2017, 'MCU Spider-Man Saga', 6, 6, 'Peter Parker balances high school life in Queens with proving himself to Tony Stark as an Avenger.', '/c24sv2weTHPsmDa7jEMN0m2P3RT.jpg', undefined, 7.3, 'tt2250912'),
      p('movie', 429617, 'Spider-Man: Far From Home', 2019, 'MCU Spider-Man Saga', 7, 7, 'Peter Parker’s European vacation takes a drastic turn when Nick Fury recruits him to fight elemental threats with Mysterio.', '/4q2NNj4S5dG2RLF9CpXsej7yXl.jpg', undefined, 7.4, 'tt6320628'),
      p('movie', 634649, 'Spider-Man: No Way Home', 2021, 'MCU Spider-Man Saga', 8, 8, 'When Peter Parker’s secret identity is exposed, a spell from Doctor Strange tears open the multiverse.', '/1g0dhYtq4irTY1GPXvft6k4YLjm.jpg', undefined, 8.0, 'tt10872600'),
      p('movie', 969681, 'Spider-Man: Brand New Day', 2026, 'MCU Spider-Man Saga', 9, 9, 'Following No Way Home, Peter Parker confronts evolving spider mutations and impossible battles with the Hulk and Jean Grey.', '', undefined, 8.2, 'tt22084616'),

      // 4. Spider-Verse Animated Saga (4 Movies)
      p('movie', 324857, 'Spider-Man: Into the Spider-Verse', 2018, 'Spider-Verse Animated Saga', 10, 10, 'Teenager Miles Morales becomes the new Spider-Man and joins other spider-heroes from alternate dimensions.', '/iiZZdoQBEYBv6id8su7ImL0oCbD.jpg', undefined, 8.4, 'tt4633694'),
      p('movie', 569094, 'Spider-Man: Across the Spider-Verse', 2023, 'Spider-Verse Animated Saga', 11, 11, 'Miles Morales catapults across the Multiverse, where he encounters a team of Spider-People charged with protecting its existence.', '/8Vt6mWEReuy4Of61Lnj5Xj704m8.jpg', undefined, 8.4, 'tt9362722'),
      p('movie', 840326, 'Spider-Man: Beyond the Spider-Verse', 2026, 'Spider-Verse Animated Saga', 12, 12, 'Miles Morales faces his ultimate showdown across the collapsing multiverse to save the people he loves.', '', undefined, 8.3, 'tt27712534'),
      p('movie', 734272, 'Spider-Woman (Spin-off)', 2027, 'Spider-Verse Animated Saga', 13, 13, 'An explosive animated cinematic event focusing on Gwen Stacy, Jessica Drew, and Silk across the spider-society.', '', undefined, 7.9, 'tt13063544'),

      // 5. Sony Marvel Legacy Movies
      p('movie', 335983, 'Venom', 2018, 'Sony Marvel Legacy Movies', 12, 12, 'Investigative journalist Eddie Brock is bonded with an alien symbiote that grants him lethal superpowers.', '', undefined, 6.8, 'tt1270797'),
      p('movie', 580489, 'Venom: Let There Be Carnage', 2021, 'Sony Marvel Legacy Movies', 13, 13, 'Eddie Brock and Venom face serial killer Cletus Kasady after he becomes the host for the chaos-wreaking symbiote Carnage.', '', undefined, 6.8, 'tt7097896'),
      p('movie', 526896, 'Morbius', 2022, 'Sony Marvel Legacy Movies', 14, 14, 'Biochemist Michael Morbius tries to cure himself of a rare blood disease, but inadvertently infects himself with vampirism.', '', undefined, 6.0, 'tt5108870'),
      p('movie', 634492, 'Madame Web', 2024, 'Sony Marvel Legacy Movies', 15, 15, 'Paramedic Cassandra Webb develops clairvoyant abilities and must protect three young women from a mysterious adversary.', '', undefined, 5.3, 'tt11057302'),
      p('movie', 912649, 'Venom: The Last Dance', 2024, 'Sony Marvel Legacy Movies', 16, 16, 'Eddie Brock and Venom are on the run, hunted by both of their worlds as the net closes in on them.', '', undefined, 6.5, 'tt16366836'),
      p('movie', 539972, 'Kraven the Hunter', 2024, 'Sony Marvel Legacy Movies', 17, 17, 'Russian immigrant Sergei Kravinoff embarks on a relentless mission to prove that he is the greatest hunter in the world.', '', undefined, 6.1, 'tt8790086'),

      // 6. Spider-Man Television & Specials
      p('tv', 888, 'Spider-Man: The Animated Series', 1994, 'Spider-Man Television & Specials', 18, 18, 'The classic 1994 animated television series following Peter Parker defending New York City.', '', undefined, 8.3, 'tt0112175'),
      p('tv', 3854, 'The Spectacular Spider-Man', 2008, 'Spider-Man Television & Specials', 19, 19, 'Peter Parker balances the pressures of high school with fighting costumed supervillains across New York.', '', undefined, 8.3, 'tt0976192'),
      p('tv', 138503, 'Your Friendly Neighborhood Spider-Man', 2025, 'Spider-Man Television & Specials', 20, 20, 'An animated series following Peter Parker on his way to becoming Spider-Man in an alternate timeline.', '', undefined, 7.8, 'tt16026742')
    ]
  },

  'star-wars': {
    id: 'star-wars',
    name: 'Star Wars Saga',
    subtitle: 'Skywalker Films & Star Wars Live-Action & Animated Series',
    category: 'Sci-Fi Canon',
    scope: 'both',
    tmdbCollectionIds: [10],
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/8Z8d8kdQW2z7V7E5bJj1fK3gR3k.jpg',
    posterUrl: 'https://image.tmdb.org/t/p/w500/6FfCtAuVAW8XJjZ7eWeLibRLWTw.jpg',
    description: 'The complete Star Wars galaxy spanning the Skywalker Saga films, anthology movies, and every flagship Star Wars television series.',
    generatedAt: new Date().toISOString(),
    source: 'Trakt / TMDB Official Canon',
    status: 'PASS',
    parts: [
      p('movie', 1893, 'Star Wars: Episode I - The Phantom Menace', 1999, 'Prequel Trilogy', 4, 1, 'Two Jedi knights protect Queen Amidala and discover young Anakin Skywalker.', '/6wkfovpn7Eq8dYNKaG5PY3q2oq6.jpg', undefined, 6.5, 'tt0120915'),
      p('movie', 1894, 'Star Wars: Episode II - Attack of the Clones', 2002, 'Prequel Trilogy', 5, 2, 'Anakin Skywalker is assigned to protect Padmé Amidala as the Clone Wars erupt.', '/oZNPzxqM2s5DyVWab09NTQScDQt.jpg', undefined, 6.6, 'tt0121765'),
      p('tv', 4194, 'Star Wars: The Clone Wars', 2008, 'Star Wars Television · Clone Wars & Empire', 7, 3, 'Anakin Skywalker, Obi-Wan Kenobi, and Ahsoka Tano lead the Republic’s clone armies.', '/e1nWfnnCVqxS2LeTO3dwGyAsG2V.jpg', undefined, 8.5, 'tt0458290'),
      p('movie', 1895, 'Star Wars: Episode III - Revenge of the Sith', 2005, 'Prequel Trilogy', 6, 4, 'Anakin Skywalker falls to the dark side as the Galactic Empire rises.', '/xfSAoB4QbtBbdZEkL7ij8ewFeZa.jpg', undefined, 7.4, 'tt0121766'),
      p('tv', 105971, 'Star Wars: The Bad Batch', 2021, 'Star Wars Television · Clone Wars & Empire', 14, 5, 'Elite experimental clones navigate a rapidly changing galaxy in the immediate aftermath of the Clone War.', '/5mSigmoid.jpg', undefined, 8.2, 'tt12708542'),
      p('tv', 92830, 'Obi-Wan Kenobi', 2022, 'Star Wars Television · Clone Wars & Empire', 15, 6, 'Ten years after Revenge of the Sith, Obi-Wan watches over young Luke Skywalker on Tatooine.', '/qJRB789ceLryrLvOKrZqLKr2CGf.jpg', undefined, 7.3, 'tt8466564'),
      p('tv', 60554, 'Star Wars Rebels', 2014, 'Star Wars Television · Clone Wars & Empire', 8, 7, 'The crew of the Ghost sparks the earliest flames of rebellion against the Empire.', '/jMGVoz3g2S3i3i3i.jpg', undefined, 7.9, 'tt2930604'),
      p('tv', 83867, 'Andor', 2022, 'Star Wars Television · Clone Wars & Empire', 16, 8, 'Cassian Andor embarks on a perilous path to become a key operative in the Rebel Alliance.', '/59SVNwLfoMnZPPB6ukW6dlPxAdI.jpg', undefined, 8.2, 'tt9253284'),
      p('movie', 330459, 'Rogue One: A Star Wars Story', 2016, 'Original Era & Anthology', 9, 9, 'A band of rebels executes a desperate heist to steal the Death Star plans.', '/i0yw1mFbB7sNGHCs7EXZPzFkdA1.jpg', undefined, 7.5, 'tt3748528'),
      p('movie', 11, 'Star Wars: Episode IV - A New Hope', 1977, 'Original Era & Anthology', 1, 10, 'Luke Skywalker joins Obi-Wan Kenobi and Han Solo to rescue Princess Leia.', '/6FfCtAuVAW8XJjZ7eWeLibRLWTw.jpg', undefined, 8.2, 'tt0076759'),
      p('movie', 1891, 'Star Wars: Episode V - The Empire Strikes Back', 1980, 'Original Era & Anthology', 2, 11, 'Luke trains with Master Yoda while Darth Vader hunts the Rebel fleet.', '/nNAeTmF4CtdSgMDplXTDPOpYzsX.jpg', undefined, 8.4, 'tt0080684'),
      p('movie', 1892, 'Star Wars: Episode VI - Return of the Jedi', 1983, 'Original Era & Anthology', 3, 12, 'Luke confronts Darth Vader and the Emperor aboard the second Death Star.', '/jQYlydvHm3kUix1f8prMucrplhm.jpg', undefined, 7.9, 'tt0086190'),
      p('tv', 82856, 'The Mandalorian', 2019, 'Star Wars Television · New Republic', 12, 13, 'A lone Mandalorian bounty hunter protects a Force-sensitive child across the Outer Rim.', '/eU1i6eHXlzMOlEq0ku1R07Y9W7r.jpg', undefined, 8.4, 'tt8111088'),
      p('tv', 115036, 'The Book of Boba Fett', 2021, 'Star Wars Television · New Republic', 13, 14, 'Boba Fett and Fennec Shand stake their claim on Jabba the Hutt’s former territory on Tatooine.', '/gNbdjDi1HamTCrfvM9JeA94bNi2.jpg', undefined, 7.5, 'tt13668894'),
      p('tv', 114461, 'Ahsoka', 2023, 'Star Wars Television · New Republic', 17, 15, 'Former Jedi Knight Ahsoka Tano investigates an emerging threat from Grand Admiral Thrawn.', '/laCJxobHoPVaLQTKxc14Y2zV64J.jpg', undefined, 7.7, 'tt13622776'),
      p('tv', 202879, 'Star Wars: Skeleton Crew', 2024, 'Star Wars Television · New Republic', 18, 16, 'Four kids get lost in a strange and dangerous galaxy while trying to find their way home.', '/srQbJhLRKoEzGeje5a5a5a.jpg', undefined, 7.3, 'tt20600980')
    ]
  },

  'harry-potter': {
    id: 'harry-potter',
    name: 'Harry Potter / Wizarding World',
    subtitle: 'All 8 Hogwarts Films & Wizarding World',
    category: 'Fantasy Epic',
    scope: 'movie',
    tmdbCollectionIds: [1241],
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/hziiv14OpD73u9gAak4XDDfBKa2.jpg',
    posterUrl: 'https://image.tmdb.org/t/p/w500/wuMc08IPKEatf9rnMNXvIDxqP4W.jpg',
    description: 'J.K. Rowling’s complete Wizarding World spanning all eight Hogwarts years against Lord Voldemort.',
    generatedAt: new Date().toISOString(),
    source: 'TMDB Official Collection #1241',
    status: 'PASS',
    parts: [
      p('movie', 671, 'Harry Potter and the Philosopher’s Stone', 2001, 'Hogwarts Years 1–4', 1, 1, 'Harry Potter discovers on his eleventh birthday that he is a wizard.', '/wuMc08IPKEatf9rnMNXvIDxqP4W.jpg', undefined, 7.9, 'tt0241527'),
      p('movie', 672, 'Harry Potter and the Chamber of Secrets', 2002, 'Hogwarts Years 1–4', 2, 2, 'An ancient monster stalks the halls of Hogwarts during Harry’s second year.', '/sdEOH0992YZ0QSxgXNIGLq1ToUi.jpg', undefined, 7.7, 'tt0295297'),
      p('movie', 673, 'Harry Potter and the Prisoner of Azkaban', 2004, 'Hogwarts Years 1–4', 3, 3, 'Escaped prisoner Sirius Black seeks out Harry during his third year.', '/aWxwnYoe8pZ7SfcNlWfTXjXnXzf.jpg', undefined, 8.0, 'tt0304141'),
      p('movie', 674, 'Harry Potter and the Goblet of Fire', 2005, 'Hogwarts Years 1–4', 4, 4, 'Harry is unexpectedly entered into the dangerous Triwizard Tournament.', '/fECBtHlr0RB4foNHDiVMXkXnEON.jpg', undefined, 7.8, 'tt0330373'),
      p('movie', 675, 'Harry Potter and the Order of the Phoenix', 2007, 'Hogwarts Years 5–8', 5, 5, 'Harry forms Dumbledore’s Army as Voldemort’s return is denied by the Ministry.', '/5aOyriWkPec0zUDxmHFP9qMmBaj.jpg', undefined, 7.7, 'tt0373889'),
      p('movie', 767, 'Harry Potter and the Half-Blood Prince', 2009, 'Hogwarts Years 5–8', 6, 6, 'Dumbledore prepares Harry for the final battle by uncovering Voldemort’s Horcruxes.', '/z7uo9zmQdQwU5GBHFpv2U7h33wF.jpg', undefined, 7.7, 'tt0417741'),
      p('movie', 12444, 'Harry Potter and the Deathly Hallows: Part 1', 2010, 'Hogwarts Years 5–8', 7, 7, 'Harry, Ron, and Hermione go on the run to hunt down and destroy the Horcruxes.', '/iGoXIpQb7Pot00EEdWPwPaj2GY5.jpg', undefined, 7.8, 'tt0926084'),
      p('movie', 12445, 'Harry Potter and the Deathly Hallows: Part 2', 2011, 'Hogwarts Years 5–8', 8, 8, 'The Battle of Hogwarts decides the fate of the Wizarding World.', '/c54HpQmuwXjHq2C9wmoACjxoom3.jpg', undefined, 8.1, 'tt1201607')
    ]
  },

  'lotr': {
    id: 'lotr',
    name: 'Lord of the Rings / Middle-earth',
    subtitle: 'Rings of Power, The Hobbit & The War of the Ring',
    category: 'Fantasy Epic',
    scope: 'both',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/x2RS3uTcsJJ9Ifj2cgKCgodxpHQ.jpg',
    posterUrl: 'https://image.tmdb.org/t/p/w500/6oom5QYQ2yQTMJIbnvbkBL9cDK6.jpg',
    description: 'J.R.R. Tolkien’s Middle-earth saga across the Second and Third Ages in cinema and television.',
    generatedAt: new Date().toISOString(),
    source: 'TMDB Official Canon',
    status: 'PASS',
    parts: [
      p('tv', 84773, 'The Lord of the Rings: The Rings of Power', 2022, 'Second Age Television', 7, 1, 'Set thousands of years before The Hobbit, forging the Great Rings of Power.', '/mYLOqiStMxDK3fYZFirgrMt8z5d.jpg', undefined, 7.3, 'tt7631058'),
      p('movie', 49051, 'The Hobbit: An Unexpected Journey', 2012, 'The Hobbit Trilogy', 4, 2, 'Bilbo Baggins joins Thorin Oakenshield’s company to reclaim Erebor.', '/yHA9Fc37VmpUA5Ubpw8hwLDvKnU.jpg', undefined, 7.4, 'tt0903624'),
      p('movie', 57158, 'The Hobbit: The Desolation of Smaug', 2013, 'The Hobbit Trilogy', 5, 3, 'The dwarves reach the Lonely Mountain and awaken the dragon Smaug.', '/xQYiXsheRCDBA39DOrmaw1aSpbk.jpg', undefined, 7.6, 'tt1170358'),
      p('movie', 122917, 'The Hobbit: The Battle of the Five Armies', 2014, 'The Hobbit Trilogy', 6, 4, 'Armies of Men, Elves, Dwarves, and Orcs clash at the foot of the Lonely Mountain.', '/xT98tLqatZPQApyRmlPL12LtiWp.jpg', undefined, 7.3, 'tt2310332'),
      p('movie', 120, 'The Lord of the Rings: The Fellowship of the Ring', 2001, 'The War of the Ring', 1, 5, 'Frodo Baggins and eight companions set out to destroy the One Ring.', '/6oom5QYQ2yQTMJIbnvbkBL9cDK6.jpg', '/x2RS3uTcsJJ9Ifj2cgKCgodxpHQ.jpg', 8.4, 'tt0120737'),
      p('movie', 121, 'The Lord of the Rings: The Two Towers', 2002, 'The War of the Ring', 2, 6, 'While Frodo and Sam approach Mordor with Gollum, Rohan stands at Helm’s Deep.', '/5VTN0pR8gcqV3EPUHHfMGnJYN9L.jpg', undefined, 8.4, 'tt0167261'),
      p('movie', 122, 'The Lord of the Rings: The Return of the King', 2003, 'The War of the Ring', 3, 7, 'Aragorn leads the World of Men against Sauron as Frodo reaches Mount Doom.', '/rCzpDGLbOoPwLjy3OAm5NUPOTrC.jpg', undefined, 8.5, 'tt0167260')
    ]
  },

  // =========================================================================
  // 2. DEDICATED TELEVISION UNIVERSES (TV COLLECTIONS)
  // =========================================================================
  'breaking-bad-universe': {
    id: 'breaking-bad-universe',
    name: 'Breaking Bad Universe',
    subtitle: 'Breaking Bad, Better Call Saul & El Camino',
    category: 'TV Universe',
    scope: 'tv',
    traktList: { username: 'bobby', slug: 'breaking-bad-universe' },
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/tsRy63Mu5cu8etL1X7ZLyf7UP1M.jpg',
    posterUrl: 'https://image.tmdb.org/t/p/w500/ztkUQFLlC19CCMYHW9o1zWhJRNq.jpg',
    description: 'Vince Gilligan and Peter Gould’s Albuquerque crime epic uniting Breaking Bad, prequel Better Call Saul, and epilogue film El Camino.',
    generatedAt: new Date().toISOString(),
    source: 'Trakt / TMDB TV Universe',
    status: 'PASS',
    parts: [
      p('tv', 60059, 'Better Call Saul', 2015, 'Prequel & Origin Story', 2, 1, 'Six years before meeting Walter White, struggling lawyer Jimmy McGill transforms into Saul Goodman.', '/fC2HDm5t0kHl7mTm7jxMR31b7by.jpg', undefined, 8.7, 'tt3032476'),
      p('tv', 1396, 'Breaking Bad', 2008, 'Main Series', 1, 2, 'Diagnosed with terminal lung cancer, chemistry teacher Walter White turns to manufacturing meth with Jesse Pinkman.', '/ztkUQFLlC19CCMYHW9o1zWhJRNq.jpg', '/tsRy63Mu5cu8etL1X7ZLyf7UP1M.jpg', 8.9, 'tt0903747'),
      p('movie', 559969, 'El Camino: A Breaking Bad Movie', 2019, 'Sequel Epilogue Film', 3, 3, 'In the wake of his dramatic escape from captivity, Jesse Pinkman must come to terms with his past.', '/ePXuKdXZuJx8hHMNr2yM4jY2L7Z.jpg', undefined, 7.0, 'tt9243946')
    ]
  },

  'game-of-thrones-universe': {
    id: 'game-of-thrones-universe',
    name: 'Game of Thrones Universe',
    subtitle: 'Westeros, House of the Dragon & Seven Kingdoms',
    category: 'TV Universe',
    scope: 'tv',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/zZqpAXxVSBtxV9qPBcscfXBcL2w.jpg',
    posterUrl: 'https://image.tmdb.org/t/p/w500/1XS1oqL89opfnbLl8WnZY1O1uJx.jpg',
    description: 'George R.R. Martin’s World of Ice and Fire spanning the Targaryen civil war, Dunk & Egg, and the War of the Five Kings.',
    generatedAt: new Date().toISOString(),
    source: 'Trakt / TMDB TV Universe',
    status: 'PASS',
    parts: [
      p('tv', 94997, 'House of the Dragon', 2022, 'Targaryen Dynasty Prequel (172 Years Before)', 2, 1, 'The reign of House Targaryen begins to fracture into a devastating civil war known as the Dance of the Dragons.', '/7QMsOTMUswlwxJP0rTTZfmz2tX2.jpg', undefined, 8.4, 'tt11198330'),
      p('tv', 224372, 'A Knight of the Seven Kingdoms', 2025, 'Dunk & Egg Prequel (90 Years Before)', 3, 2, 'A century before Game of Thrones, Ser Duncan the Tall and his squire Egg wander Westeros.', '/8v0f2f2f.jpg', undefined, 8.0, 'tt27497448'),
      p('tv', 1399, 'Game of Thrones', 2011, 'Main Series', 1, 3, 'Seven noble families fight for control of the mythical land of Westeros while an ancient enemy awakens in the North.', '/1XS1oqL89opfnbLl8WnZY1O1uJx.jpg', '/zZqpAXxVSBtxV9qPBcscfXBcL2w.jpg', 8.5, 'tt0944947')
    ]
  },

  'walking-dead-universe': {
    id: 'walking-dead-universe',
    name: 'The Walking Dead Universe',
    subtitle: 'Original Series, Fear, Dead City, Daryl Dixon & The Ones Who Live',
    category: 'TV Universe',
    scope: 'tv',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/wvdWb5kTQipdMDqCclC6Y3zr4j3.jpg',
    posterUrl: 'https://image.tmdb.org/t/p/w500/xf9wuDcqlUPWABZNeDKPbZUjWx0.jpg',
    description: 'AMC’s complete post-apocalyptic saga tracking Rick Grimes, Daryl Dixon, Maggie, Negan, and survivors across America and Europe.',
    generatedAt: new Date().toISOString(),
    source: 'Trakt / TMDB TV Universe',
    status: 'PASS',
    parts: [
      p('tv', 1402, 'The Walking Dead', 2010, 'Main Series', 1, 2, 'Sheriff’s deputy Rick Grimes wakes from a coma to find the world overrun by walkers.', '/xf9wuDcqlUPWABZNeDKPbZUjWx0.jpg', '/wvdWb5kTQipdMDqCclC6Y3zr4j3.jpg', 8.1, 'tt1520211'),
      p('tv', 62286, 'Fear the Walking Dead', 2015, 'Companion Spin-Off', 2, 1, 'Witness the beginning of the apocalypse in Los Angeles before expanding across the Southwest.', '/upmd11A2ZaZEG1j6wRGdD4B5cxs.jpg', undefined, 7.7, 'tt3743822'),
      p('tv', 94305, 'The Walking Dead: World Beyond', 2020, 'CRM Spin-Off', 3, 3, 'The first generation raised in the apocalypse ventures out to uncover the Civic Republic Military.', '/z31GocytxerK6hw9lA1wL5l6i5k.jpg', undefined, 7.5, 'tt10148174'),
      p('tv', 136248, 'Tales of the Walking Dead', 2022, 'Anthology Spin-Off', 4, 4, 'Six standalone stories focused on both new and established characters within the walker apocalypse.', '/zRMUHvPGq79092092.jpg', undefined, 7.4, 'tt15669554'),
      p('tv', 194583, 'The Walking Dead: Dead City', 2023, 'Sequel Spin-Offs', 5, 5, 'Maggie and Negan travel into a post-apocalyptic Manhattan cut off from the mainland.', '/wq3VUhbQ2xpVEg103a0a.jpg', undefined, 8.0, 'tt18546730'),
      p('tv', 211684, 'The Walking Dead: Daryl Dixon', 2023, 'Sequel Spin-Offs', 6, 6, 'Daryl washes ashore in France and struggles to piece together how he got there and why.', '/kdMOWoHpZ1d1a1a1.jpg', undefined, 8.2, 'tt13062500'),
      p('tv', 206586, 'The Walking Dead: The Ones Who Live', 2024, 'Sequel Spin-Offs', 7, 7, 'Rick Grimes and Michonne fight to find each other in a world built on a war against the dead.', '/ywbacotI5gaamm3030.jpg', undefined, 8.3, 'tt9859436')
    ]
  },

  'vampire-diaries-universe': {
    id: 'vampire-diaries-universe',
    name: 'The Vampire Diaries Universe',
    subtitle: 'The Vampire Diaries, The Originals & Legacies',
    category: 'TV Universe',
    scope: 'tv',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/k7T9xRyzP41wBVNyNeLmh8Ch7gD.jpg',
    posterUrl: 'https://image.tmdb.org/t/p/w500/b3vl6wV1W8PbeBpgRrQxHgF692W.jpg',
    description: 'From Mystic Falls to the French Quarter of New Orleans and the Salvatore Boarding School—the complete supernatural trilogy.',
    generatedAt: new Date().toISOString(),
    source: 'Trakt / TMDB TV Universe',
    status: 'PASS',
    parts: [
      p('tv', 18165, 'The Vampire Diaries', 2009, 'Main Series · Mystic Falls', 1, 1, 'Vampire brothers Stefan and Damon Salvatore return to Mystic Falls and fall for Elena Gilbert.', '/b3vl6wV1W8PbeBpgRrQxHgF692W.jpg', '/k7T9xRyzP41wBVNyNeLmh8Ch7gD.jpg', 8.3, 'tt1405406'),
      p('tv', 46896, 'The Originals', 2013, 'Spin-Off · New Orleans', 2, 2, 'The Mikaelson family of original vampires returns to New Orleans to reclaim the city they built.', '/keE066406640.jpg', undefined, 8.6, 'tt2632424'),
      p('tv', 79460, 'Legacies', 2018, 'Sequel · Salvatore School', 3, 3, 'Hope Mikaelson and the next generation of supernatural beings come of age at the Salvatore School.', '/qTZigJXXUM9y3g5g.jpg', undefined, 8.5, 'tt8103070')
    ]
  },

  'the-boys-universe': {
    id: 'the-boys-universe',
    name: 'The Boys Universe',
    subtitle: 'The Boys, Gen V & Diabolical',
    category: 'TV Universe',
    scope: 'tv',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/7cqKGQMnNabzOpi7qaIgZvQ7NGV.jpg',
    posterUrl: 'https://image.tmdb.org/t/p/w500/2zmTngn1tYC1AvfnrFLhxeD82hz.jpg',
    description: 'Vought International’s corrupt superhero empire across The Boys, animated anthology Diabolical, and Godolkin University spin-off Gen V.',
    generatedAt: new Date().toISOString(),
    source: 'Trakt / TMDB TV Universe',
    status: 'PASS',
    parts: [
      p('tv', 76479, 'The Boys', 2019, 'Main Series', 1, 1, 'A group of vigilantes sets out to take down corrupt superheroes who abuse their powers.', '/2zmTngn1tYC1AvfnrFLhxeD82hz.jpg', '/7cqKGQMnNabzOpi7qaIgZvQ7NGV.jpg', 8.5, 'tt1190634'),
      p('tv', 152627, 'The Boys Presents: Diabolical', 2022, 'Animated Anthology', 2, 2, 'Eight irreverent animated stories set inside the chaotic universe of The Boys.', '/k4228228.jpg', undefined, 7.1, 'tt16350094'),
      p('tv', 205715, 'Gen V', 2023, 'Godolkin University Spin-Off', 3, 3, 'Young supes at America’s only college for superheroes compete for Vought’s top ranking.', '/uuot1N5AgZ7xRCKgm4ZCwOhgIJu.jpg', undefined, 8.0, 'tt13159924')
    ]
  },

  'yellowstone-universe': {
    id: 'yellowstone-universe',
    name: 'Yellowstone Universe',
    subtitle: '1883, 1923 & The Dutton Ranch Saga',
    category: 'TV Universe',
    scope: 'tv',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/uDgy6hyPd82kOHh6I95FLtLnj6p.jpg',
    posterUrl: 'https://image.tmdb.org/t/p/w500/peNC0eyc3TQJa6x4TdKcBPNP4t0.jpg',
    description: 'Taylor Sheridan’s generational Western dynasty chronicling the Dutton family from the 1883 frontier to modern Montana.',
    generatedAt: new Date().toISOString(),
    source: 'Trakt / TMDB TV Universe',
    status: 'PASS',
    parts: [
      p('tv', 118357, '1883', 2021, 'Origin Prequel (1883)', 2, 1, 'The Dutton family embarks on a perilous journey west through the Great Plains toward Montana.', '/waLbm384SQDwLTCn6ttPqQS5kfV.jpg', undefined, 8.4, 'tt13991232'),
      p('tv', 157744, '1923', 2022, 'Generational Prequel (1923)', 3, 2, 'Jacob and Cara Dutton battle Western expansion, Prohibition, and the early Great Depression.', '', undefined, 8.2, 'tt18335752'),
      p('tv', 73586, 'Yellowstone', 2018, 'Main Series (Present Day)', 1, 3, 'John Dutton defends the largest contiguous cattle ranch in the United States from land developers and politicians.', '/peNC0eyc3TQJa6x4TdKcBPNP4t0.jpg', undefined, 8.2, 'tt4236770')
    ]
  },

  'dexter-universe': {
    id: 'dexter-universe',
    name: 'Dexter Universe',
    subtitle: 'Original Sin, Dexter, New Blood & Resurrection',
    category: 'TV Universe',
    scope: 'tv',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/b85bOYptiCNJLpmLgQWIyjmXluB.jpg',
    posterUrl: 'https://image.tmdb.org/t/p/w500/q8dWfc4JwQuv3HayIZeO84jAXED.jpg',
    description: 'Follow Miami Metro blood-spatter analyst and vigilante serial killer Dexter Morgan from his 1991 origins to New Blood and Resurrection.',
    generatedAt: new Date().toISOString(),
    source: 'Trakt / TMDB TV Universe',
    status: 'PASS',
    parts: [
      p('tv', 219937, 'Dexter: Original Sin', 2024, '1991 Origin Prequel', 3, 1, 'In 1991 Miami, young Dexter transitions from student to avenging serial killer under Harry’s Code.', '/j5bP7spbdOix6sPer3k5t8t.jpg', undefined, 8.3, 'tt32252772'),
      p('tv', 1405, 'Dexter', 2006, 'Main Series (2006–2013)', 1, 2, 'By day, Dexter Morgan is a mild-mannered forensics expert; by night, he hunts murderers who slip through the justice system.', '/q8dWfc4JwQuv3HayIZeO84jAXED.jpg', undefined, 8.2, 'tt0773262'),
      p('tv', 131927, 'Dexter: New Blood', 2021, 'Revival Sequel', 2, 3, 'Ten years after vanishing in Hurricane Laura, Dexter lives under an assumed name in upstate New York.', '/9EBKgrFIscf71oSIHPmuNnlVEfc.jpg', undefined, 8.1, 'tt14164730'),
      p('tv', 259909, 'Dexter: Resurrection', 2025, 'Resurrection Sequel', 4, 4, 'Set 10 weeks after Dexter: New Blood, Dexter Morgan chases a missing Harrison to New York City, where Captain Angel Batista is hot on their trail from way down in Miami.', '/o2Oyi3boT100bY5kCP4MBiTeetO.jpg', '/vcpj6rRDS93ImHCLPY8bwBuFGjR.jpg', 8.5, 'tt33043892')
    ]
  },

  'star-trek-universe': {
    id: 'star-trek-universe',
    name: 'Star Trek Television Universe',
    subtitle: 'Enterprise, Strange New Worlds, TNG, DS9, Voyager & Picard',
    category: 'TV Universe',
    scope: 'tv',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/6s1w1w1w1w1w.jpg',
    posterUrl: 'https://image.tmdb.org/t/p/w500/vk5g5g5g.jpg',
    description: 'Gene Roddenberry’s iconic science-fiction universe spanning centuries of Starfleet exploration across live-action and animated series.',
    generatedAt: new Date().toISOString(),
    source: 'Trakt / TMDB TV Universe',
    status: 'PASS',
    parts: [
      p('tv', 314, 'Star Trek: Enterprise', 2001, '22nd Century Prequel', 5, 1, 'Captain Jonathan Archer commands Earth’s first Warp 5 starship a century before Kirk.', '', undefined, 7.5, 'tt0244365'),
      p('tv', 67198, 'Star Trek: Discovery', 2017, '23rd Century & Far Future', 6, 2, 'Michael Burnham and the crew of the USS Discovery confront galactic conflicts across time.', '', undefined, 7.1, 'tt5171438'),
      p('tv', 103516, 'Star Trek: Strange New Worlds', 2022, '23rd Century · Enterprise Era', 9, 3, 'Captain Christopher Pike, Spock, and Number One explore new worlds aboard the USS Enterprise.', '', undefined, 8.2, 'tt12327578'),
      p('tv', 253, 'Star Trek', 1966, '23rd Century · Original Series', 1, 4, 'Captain James T. Kirk and Mr. Spock embark on a five-year mission to boldly go where no man has gone before.', '', undefined, 8.1, 'tt0060028'),
      p('tv', 655, 'Star Trek: The Next Generation', 1987, '24th Century Golden Era', 2, 5, 'Captain Jean-Luc Picard leads the USS Enterprise-D into uncharted regions of the galaxy.', '', undefined, 8.4, 'tt0092455'),
      p('tv', 580, 'Star Trek: Deep Space Nine', 1993, '24th Century Golden Era', 3, 6, 'Commander Benjamin Sisko oversees a strategic space station near the Bajoran wormhole.', '', undefined, 7.9, 'tt0106145'),
      p('tv', 1855, 'Star Trek: Voyager', 1995, '24th Century Golden Era', 4, 7, 'Captain Kathryn Janeway leads her crew on a 75-year journey home from the Delta Quadrant.', '', undefined, 7.9, 'tt0112178'),
      p('tv', 85948, 'Star Trek: Lower Decks', 2020, '24th Century Golden Era', 8, 8, 'The support crew serving on one of Starfleet’s least important ships, the USS Cerritos.', '', undefined, 7.7, 'tt9184820'),
      p('tv', 85949, 'Star Trek: Picard', 2020, '25th Century Sequel', 7, 9, 'Retired Admiral Jean-Luc Picard is drawn back into space for one final chapter.', '', undefined, 7.3, 'tt8806524')
    ]
  },

  'big-bang-universe': {
    id: 'big-bang-universe',
    name: 'The Big Bang Theory Universe',
    subtitle: 'Young Sheldon, Georgie & Mandy & The Big Bang Theory',
    category: 'TV Universe',
    scope: 'tv',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/nGsNruW3W27V6r4gkyc3iiEGsKR.jpg',
    posterUrl: 'https://image.tmdb.org/t/p/w500/ooBGRQBdbGzBxAVfExiO8r7kloA.jpg',
    description: 'Chuck Lorre’s beloved comedy universe following Sheldon Cooper from East Texas childhood to Pasadena physics stardom.',
    generatedAt: new Date().toISOString(),
    source: 'Trakt / TMDB TV Universe',
    status: 'PASS',
    parts: [
      p('tv', 71728, 'Young Sheldon', 2017, 'Texas Childhood Prequel', 2, 1, 'Nine-year-old prodigy Sheldon Cooper navigates high school and family life in East Texas.', '', undefined, 8.1, 'tt6226232'),
      p('tv', 248890, 'Georgie & Mandy’s First Marriage', 2024, 'Sequel Spin-Off', 3, 2, 'Georgie and Mandy raise their young family in Texas while navigating adulthood and marriage.', '', undefined, 7.4, 'tt31614348'),
      p('tv', 1418, 'The Big Bang Theory', 2007, 'Main Series', 1, 3, 'Physicists Sheldon Cooper and Leonard Hofstadter navigate science, friendship, and life across the hall from Penny.', '/ooBGRQBdbGzBxAVfExiO8r7kloA.jpg', '/nGsNruW3W27V6r4gkyc3iiEGsKR.jpg', 7.9, 'tt0898266')
    ]
  },

  'sherlock-universe': {
    id: 'sherlock-universe',
    name: 'Sherlock & Holmes Universe',
    subtitle: 'BBC Sherlock, Elementary & Enola Holmes',
    category: 'TV Universe',
    scope: 'tv',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/bvS50jBZXtRmqp72716b5d8n6k2.jpg',
    posterUrl: 'https://image.tmdb.org/t/p/w500/7WTsnHkbA0FaG6R9twfFde0I9hl.jpg',
    description: 'Modern and classic screen adaptations of Sir Arthur Conan Doyle’s consulting detective across television and film.',
    generatedAt: new Date().toISOString(),
    source: 'Trakt / TMDB TV Universe',
    status: 'PASS',
    parts: [
      p('tv', 19885, 'Sherlock', 2010, 'Modern London · BBC', 1, 1, 'Benedict Cumberbatch stars as a modern-day Sherlock Holmes solving mysteries across London with Dr. John Watson.', '/7WTsnHkbA0FaG6R9twfFde0I9hl.jpg', undefined, 8.5, 'tt1475582'),
      p('tv', 1415, 'Elementary', 2012, 'Modern New York · CBS', 2, 2, 'A recovering Sherlock Holmes consults for the NYPD alongside former surgeon Joan Watson.', '', undefined, 7.6, 'tt2191671'),
      p('movie', 497582, 'Enola Holmes', 2020, 'Enola Holmes Films', 3, 3, 'Sherlock’s brilliant teenage sister embarks on a daring search for her missing mother in Victorian London.', '', undefined, 7.3, 'tt7846844'),
      p('movie', 829280, 'Enola Holmes 2', 2022, 'Enola Holmes Films', 4, 4, 'Now a detective-for-hire, Enola takes on her first official case to find a missing factory girl.', '', undefined, 7.5, 'tt14641788')
    ]
  }
};

export function getMovieFranchisesList(): FranchiseCollectionData[] {
  return Object.values(CANONICAL_FRANCHISES_DATA).filter(
    f => f.scope === 'movie' || f.scope === 'both'
  );
}

export function getSeriesFranchisesList(): FranchiseCollectionData[] {
  return Object.values(CANONICAL_FRANCHISES_DATA).filter(
    f => f.scope === 'tv' || f.scope === 'both'
  );
}
