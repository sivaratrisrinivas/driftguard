import type { RubricCriterion, SubmissionRecord } from "@/lib/types";
import { stripIdentifyingInfo } from "@/lib/ingest";
import { assignAlphabeticalRanks } from "@/lib/harness";

export const DEFAULT_RUBRIC: RubricCriterion[] = [
  {
    id: "thesis",
    name: "Thesis & Claim Precision",
    maxPoints: 25,
    anchors: {
      high: "22–25: Specific, falsifiable policy claim with clear geographic scope and tradeoff.",
      mid: "16–21: Identifiable stance, but scope or condition stays vague.",
      low: "0–15: Topic summary or generic opinion without an arguable claim.",
    },
  },
  {
    id: "evidence",
    name: "Evidence & Empirical Grounding",
    maxPoints: 30,
    anchors: {
      high: "26–30: Cites concrete city cases, transit metrics, or mechanisms tied to the claim.",
      mid: "19–25: Plausible examples, but leans on assertion rather than specifics.",
      low: "0–18: Anecdotal impressions or unsupported generalizations.",
    },
  },
  {
    id: "counterargument",
    name: "Counterargument & Tradeoffs",
    maxPoints: 25,
    anchors: {
      high: "22–25: Steelmans disability access, freight, or merchant risk with real mitigations.",
      mid: "16–21: Mentions opposition briefly without testing its strongest point.",
      low: "0–15: Ignores tradeoffs or dismisses critics as self-interested.",
    },
  },
  {
    id: "clarity",
    name: "Clarity & Structural Discipline",
    maxPoints: 20,
    anchors: {
      high: "18–20: Crisp paragraph focus, clean transitions, zero filler.",
      mid: "13–17: Readable overall, with occasional repetition or loose structure.",
      low: "0–12: Rambling organization or unclear logical progression.",
    },
  },
];

interface RawDemoEssay {
  studentName: string;
  studentId: string;
  filename: string;
  rawText: string;
}

const RAW_DEMO_ESSAYS: RawDemoEssay[] = [
  {
    studentName: "Alvarez, Sofia",
    studentId: "482910",
    filename: "alvarezsofia_482910_991201_downtown_cars.docx",
    rawText: `Name: Sofia Alvarez
Student ID: 482910
Course: Urban Policy 210

Cities should replace private through-traffic in historic downtown cores with timed delivery windows and high-frequency shuttle loops, rather than imposing a blanket ban that treats every vehicle identically. Narrow medieval and pre-war street grids were never scaled for private SUVs, and every parked car occupies roughly 160 square feet of public land that could carry pedestrians or outdoor seating.

Pontevedra, Spain offers the clearest proof of mechanism. After closing its 300,000-square-meter historic center to private cars in 1999 while keeping underground perimeter garages and morning freight hours, central CO2 emissions fell by 67 percent and downtown retail gained roughly 12,000 new residents over two decades. Foot traffic rises when walking stops feeling like dodging metal.

The strongest objection comes from disability advocates and small grocers who depend on door-to-door access. A blanket ban would rightly fail them. The fix is permit-based curb access: blue-badge paratransit, emergency vehicles, and electric micro-freight between 6:00 and 10:30 AM, paired with zero-step curb retrofits.

Car-free cores succeed not through purity, but through priority. Once private pass-through commuting is removed, historic streets finally serve the people who actually live, shop, and work there.`,
  },
  {
    studentName: "Bhatia, Rohan",
    studentId: "482911",
    filename: "bhatiarohan_482911_991202_urban_core.pdf",
    rawText: `Student: Rohan Bhatia
ID: 482911

Banning private cars from historic downtowns sounds great on postcards, yet it often backfires in North American cities that lack European rail density. If a downtown core depends on suburban commuters and has buses that arrive every twenty-five minutes, removing private cars simply shifts retail spending to suburban strip malls with free parking.

In several mid-sized U.S. cities during the 1970s, pedestrian malls failed precisely because transit access was never upgraded before the bollards went up. Out of more than 200 American pedestrian malls built between 1959 and 1980, roughly 85 percent were later reopened to cars. Only college towns like Boulder's Pearl Street or Charlottesville survived because dense foot traffic already existed nearby.

Supporters argue that congestion pricing or car bans force transit ridership up, and in London or Stockholm that worked because rail alternatives were already mature. Without pre-funded ten-minute bus headways and park-and-ride garages at the edge of the district, a car ban punishes working-class shift workers who cannot afford central rents.

Historic cores should earn car-free status sequentially: fund reliable transit first, price curbside parking honestly second, and close streets to private cars only once riders have a real substitute.`,
  },
  {
    studentName: "Carter, Liam",
    studentId: "482912",
    filename: "carterliam_482912_991203_essay_final.txt",
    rawText: `Name: Liam Carter
Student ID: 482912

I think cities should definitely ban cars from downtown areas because cars cause a lot of pollution and traffic jams. Whenever I visit the old part of town on weekends, it is super loud and stressful trying to cross the street because drivers are always honking and looking for parking spots.

Walking around Europe is much nicer because there are plazas where people can sit at cafes and listen to street musicians without breathing exhaust fumes. If we did the same thing here, more tourists would come and businesses would probably make more money because people would stay longer. Also climate change is a huge issue and fewer cars means less carbon in the air.

Some business owners complain that their customers won't be able to park right outside the store, which is a fair point I guess, though most people could just walk a few blocks or take an Uber. Overall the benefits of cleaner air and safer streets are way bigger than the inconvenience of not driving right up to the front door. Cities are for people, not cars, so we should ban private cars downtown as soon as possible.`,
  },
  {
    studentName: "Chen, Mei-Ling",
    studentId: "482913",
    filename: "chenmeiling_482913_991204_historic_cores.docx",
    rawText: `Author: Mei-Ling Chen
SIS ID: 482913

Historic downtowns should adopt dynamic congestion pricing before attempting permanent physical car bans, because pricing captures the bulk of traffic reduction while preserving emergency flexibility and generating dedicated transit revenue.

Stockholm's 2006 trial demonstrated that a modest time-of-day toll cut inner-city traffic by roughly 20 percent almost overnight, lowered particulate emissions, and funded bus expansion before voters permanently approved it by referendum. Unlike a hard physical ban, a cordon price allows a plumber carrying heavy equipment or a parent rushing to a clinic to enter when the trip truly matters, while filtering out low-value pass-through traffic.

Critics rightly note that tolls are regressive if flat fees take a larger share of a low-income commuter's paycheck. That risk is real, yet it is solvable through automatic low-income exemptions, off-peak discounts, and dedicating 100 percent of net toll revenue to frequent local bus corridors serving lower-income neighborhoods.

Physical pedestrianization still belongs on the narrowest shopping lanes where sidewalks are under six feet wide. Across the wider historic district, however, pricing achieves cleaner air and calmer streets without the brittle politics of an outright prohibition.`,
  },
  {
    studentName: "Delgado, Mateo",
    studentId: "482914",
    filename: "delgadomateo_482914_991205_car_ban.pdf",
    rawText: `Name: Mateo Delgado
Email: mdelgado@univ.edu

Cities should keep private cars out of historic cores during peak daytime hours (10 AM to 8 PM) while preserving overnight resident access. Historic districts were laid out for horses and foot traffic; squeezing modern two-ton vehicles through twelve-foot lanes creates both vibration damage to masonry foundations and severe pedestrian injury risk.

Research from Ghent, Belgium after its 2017 circulation plan shows that dividing the historic center into traffic cells—eliminating through-driving while still letting residents reach their own zone via the ring road—boosted cycling mode share by over 10 percentage points and cut center-city traffic jams sharply without collapsing downtown commerce.

Merchants frequently overestimate how many of their customers arrive by car. In studies across Toronto, Berlin, and New York, shopkeepers guessed that 40 to 50 percent of patrons drove, when actual surveys showed fewer than 15 percent did, and cyclists and walkers spent more per month because they visited more frequently.

Still, elderly residents who live inside the core need guaranteed drop-off lanes and subsidized electric shuttles. A daytime-only circulation plan balances historic preservation with practical daily mobility.`,
  },
  {
    studentName: "Edwards, Hannah",
    studentId: "482915",
    filename: "edwardshannah_482915_991206_essay.docx",
    rawText: `Name: Hannah Edwards
ID: 482915

Banning private cars in historic downtowns is a complicated issue with pros and cons on both sides. On one hand, downtown areas have old buildings and narrow roads that get very congested when too many people drive through them. Removing cars makes the air cleaner and lets restaurants put tables outside, which looks inviting.

On the other hand, many people rely on their cars every day to get to work, drop off children, or buy groceries. Public transportation in many cities is unreliable or does not reach outer neighborhoods. If a city bans cars without fixing its buses and trains, people will feel frustrated and avoid downtown altogether.

There are also questions about deliveries for local stores and access for people with mobility challenges. Some cities have tried partial bans on weekends, which seems like a decent compromise because people can enjoy a walkable street on Saturday while still driving during the workweek.

In conclusion, cities should look carefully at their own transit systems and talk to local residents before deciding whether to ban private cars from historic downtown cores.`,
  },
  {
    studentName: "Farouk, Nadia",
    studentId: "482916",
    filename: "farouknadia_482916_991207_urban_essay.txt",
    rawText: `Student: Nadia Farouk
Student ID: 482916

Historic downtowns should ban private cars permanently on core commercial streets, provided the city pairs the closure with municipal cargo-bike hubs and protected perimeter transit transfers. The debate is routinely misframed as "cars versus nostalgia," when the real trade-off is spatial productivity.

A single urban travel lane carries roughly 1,500 people per hour in private automobiles, compared to 9,000 on foot or over 10,000 on dedicated bus rapid transit. In Madrid's low-emission central zone, retail spending on Gran Via rose 9.5 percent during the first holiday season after private through-traffic was restricted, contradicting warnings of an economic collapse.

The legitimate failure mode is displacement: if private cars are merely pushed onto adjacent residential streets, outer-ring neighborhoods absorb the noise and asthma burden. Cities must therefore pair core closures with traffic calming on border streets and real-time freight consolidation centers at the perimeter, where large diesel vans transfer pallets to quiet electric cargo tricycles.

When a city reallocates scarce historic pavement from moving metal to human exchange—and prevents spillover onto working-class border blocks—pedestrianization becomes an economic engine rather than a boutique amenity.`,
  },
  {
    studentName: "Gomez, Diego",
    studentId: "482917",
    filename: "gomezdiego_482917_991208_cars_downtown.docx",
    rawText: `Name: Diego Gomez
Student ID: 482917

Cities should NOT ban private cars from historic downtowns because personal freedom and accessibility matter more than aesthetic trends. Most working families live outside the city center where housing is affordable, and driving is the only realistic way to reach downtown clinics, courthouses, and family-owned restaurants.

When cities close streets to cars, parking becomes scarce and expensive, turning historic districts into exclusive playgrounds for wealthy residents who can afford to live within walking distance. Small hardware stores and repair shops cannot survive on foot traffic alone when customers need to haul heavy items home.

Proponents point to European cities like Amsterdam, but those cities are centuries older, much denser, and have completely different weather and transit budgets. Copying Amsterdam in a sprawling city with hot summers or freezing winters ignores how real residents live.

Instead of banning cars, cities should invest in smarter traffic signals, cleaner electric vehicles, and better underground parking structures so historic centers remain open to everyone regardless of where they live.`,
  },
  {
    studentName: "Hernandez, Camila",
    studentId: "482918",
    filename: "hernandezcamila_482918_991209_policy_memo.pdf",
    rawText: `Name: Camila Hernandez
ID: 482918

Rather than debating an all-or-nothing ban, cities should convert historic downtowns into "superblocks" on the Barcelona model: private cars remain allowed on perimeter arterial roads, while interior historic streets restrict access to residents, emergency services, and deliveries capped at 10 km/h.

Barcelona's Poblenou and Sant Antoni superblocks reduced interior nitrogen dioxide levels by up to 25 percent, expanded public play space, and lowered ambient street noise without severing the district from the broader metropolitan road network. Crucially, the design did not require tearing up existing transit lines or spending billions on new subways before implementation; paint, planters, and modal filters delivered immediate measurable results.

The hardest critique is boundary congestion—whether funneling traffic onto perimeter arterials worsens air quality for residents living on those avenues. Early evaluations in Barcelona showed modest peripheral increases until bus lanes and signal timing were recalibrated along the ring roads.

Superblocks work because they change street hierarchy rather than declaring war on drivers. Inside the historic core, pedestrians set the pace; along the perimeter, regional mobility continues.`,
  },
  {
    studentName: "Ibrahim, Tariq",
    studentId: "482919",
    filename: "ibrahimtariq_482919_991210_downtown_core.txt",
    rawText: `Student: Tariq Ibrahim
Student ID: 482919

Banning private cars from historic cores is overdue if cities are serious about both public health and structural preservation. Heavy vehicle traffic releases nitrogen oxides and sulfur compounds that chemically accelerate the erosion of limestone and sandstone facades, costing municipalities millions in restoration bills that drivers never pay.

In Florence and Rome, limited-traffic zones (ZTLs) enforced by automated license-plate cameras cut non-resident vehicle entries by more than 40 percent while keeping exemptions for registered residents, taxis, and disabled permit holders. Automated enforcement also avoids the visual clutter of physical barriers and lets ambulances pass at full speed.

Opponents argue that ZTL fines feel like a trap for tourists and suburban visitors unfamiliar with signage. That is an engineering problem, not a flaw in the policy: clear illuminated gantry signs, GPS navigation integration, and a one-time warning for first-time out-of-region plates eliminate gotcha tickets.

Historic architecture is non-renewable. Letting private commuters use fifteenth- or nineteenth-century streetscapes as free shortcuts imposes irreversible wear for trivial time savings.`,
  },
  {
    studentName: "Jackson, Marcus",
    studentId: "482920",
    filename: "jacksonmarcus_482920_991211_essay_draft.docx",
    rawText: `Name: Marcus Jackson
ID: 482920

Cars have been a big part of modern cities for over a hundred years, and now lots of planners want to ban them from historic downtowns. There are definitely some good reasons for this, like less smog and fewer accidents with pedestrians. Nobody likes getting stuck in downtown gridlock when they are just trying to grab dinner.

At the same time, banning cars everywhere downtown could hurt older people or families who can't walk long distances. If someone has bad knees, telling them to walk half a mile from a parking garage is pretty harsh. Also delivery trucks have to get to restaurants somehow, otherwise the restaurants will close down.

Maybe cities could try closing just two or three streets first and see what happens. If shops do better and people like it, they can expand it. If traffic gets way worse on nearby streets, they can undo it. Testing things out slowly makes more sense than passing a huge permanent ban right away.`,
  },
  {
    studentName: "Kim, Ji-Hoon",
    studentId: "482921",
    filename: "kimjihoon_482921_991212_urban_policy.pdf",
    rawText: `Name: Ji-Hoon Kim
Student ID: 482921

Cities should phase out private cars in historic cores through reversible six-month pilot corridors—not permanent ordinances—because empirical local data dissolves ideological gridlock faster than public hearings.

When New York City closed parts of Broadway around Times Square and Herald Square in 2009 using cheap lawn chairs and temporary paint, critics predicted catastrophic Midtown gridlock. Instead, pedestrian injuries fell 35 percent, taxi travel times along the avenue improved 17 percent due to simplified intersections, and retail rents climbed into the top ten globally. Because the pilot was explicitly reversible, skeptics allowed the test to run and the data settled the argument.

A valid concern is that pilots often favor well-organized downtown business improvement districts while neglecting small immigrant-owned shops that lack representation on planning boards. Cities must therefore require baseline sales-tax tracking and multilingual merchant outreach before making any pilot permanent.

Treating car-free cores as testable hypotheses rather than moral crusades lets cities keep what works, fix delivery bottlenecks in real time, and build durable political consent.`,
  },
  {
    studentName: "Kowalski, Anna",
    studentId: "482922",
    filename: "kowalskianna_482922_991213_historic_streets.docx",
    rawText: `Author: Anna Kowalski
Student ID: 482922

Removing private cars from historic downtowns is justified primarily on safety and child-independence grounds, yet it will fail politically unless cities simultaneously unbundle parking from downtown housing and lower transit fares.

In Oslo, removing roughly 700 on-street parking spaces in the city center and replacing them with bike lanes, benches, and playgrounds coincided with a landmark 2019 milestone: zero pedestrian or cyclist fatalities across the entire city for a full calendar year. Narrow historic lanes with blind corners are inherently lethal when mixed with modern high-hood SUVs.

Critics argue that removing curb parking destroys the convenience of quick errands. Yet curb spaces are routinely monopolized by long-term parkers circling for free spots, generating up to 30 percent of downtown traffic congestion in Shoup's urban parking studies. Converting curb lanes into fifteen-minute loading zones and accessible drop-off bays actually improves turnover for errands.

Safer, quieter cores are not a luxury for tourists—they restore streets to children, elders, and neighbors who have been priced out of public space by private steel.`,
  },
  {
    studentName: "Lopez, Elena",
    studentId: "482923",
    filename: "lopezelena_482923_991214_downtown_ban.txt",
    rawText: `Name: Elena Lopez
ID: 482923

Historic downtowns should not ban private cars outright; instead they should cap vehicle speeds at 15 mph, widen sidewalks, and eliminate free on-street parking. The core problem in historic districts is not the mere presence of an occasional car, but high-speed through-traffic and subsidized curb storage.

In Dutch "woonerf" (living street) designs, cars are legally guests: there are no raised curbs separating road from sidewalk, pavers force drivers to crawl at walking pace, and pedestrians always hold right-of-way. This achieves nearly all the safety and livability gains of a car ban while letting residents unload groceries, taxis reach hotels, and wheelchair users arrive directly at entrances.

Advocates of total bans counter that even slow cars consume visual space and emit tailpipe exhaust. That objection weakens rapidly as urban fleets electrify and as high parking prices remove 80 percent of non-essential vehicles anyway.

Shared slow streets respect human scale without creating the enforcement headaches and access exclusions of hard vehicular bans.`,
  },
  {
    studentName: "Mensah, Kwame",
    studentId: "482924",
    filename: "mensahkwame_482924_991215_urban_core.docx",
    rawText: `Student: Kwame Mensah
Student ID: 482924

Cities should ban private cars from historic cores only when coupled with anti-displacement commercial rent protections, because pedestrianization reliably spikes foot traffic—and with it, commercial rents that push out legacy neighborhood businesses.

In multiple European and North American historic districts, beautification and car removal lifted retail footfall by 20 to 40 percent, which landlords quickly capitalized into higher lease renewals. Independent tailors, barbers, and family eateries were replaced by international chains and souvenir boutiques. A livable street that erases the community that built it is only half a victory.

Opponents of rent stabilization argue that capping commercial leases discourages property maintenance. A narrower, cleaner tool is right-of-first-refusal for legacy tenants, municipal ground-floor retail trusts, and property-tax rebates tied to keeping rents within inflation for independent shops.

Pedestrianizing historic cores is overwhelmingly good urban design—cleaner air, higher social trust, safer crossings—but without tenure protection for small merchants, cities risk turning living neighborhoods into open-air theme parks.`,
  },
  {
    studentName: "Nguyen, Linh",
    studentId: "482925",
    filename: "nguyenlinh_482925_991216_essay.pdf",
    rawText: `Name: Linh Nguyen
ID: 482925

Banning private cars from historic downtown cores makes sense economically, environmentally, and socially. Cars take up way too much room in old cities that were built centuries before highways existed. When you remove cars, streets become cooler because cities can plant shade trees instead of maintaining wide asphalt lanes.

Ljubljana, Slovenia closed its historic center to private cars in 2007 and introduced free small electric shuttles called Kavalirs that residents and visitors can hail on demand. Noise levels dropped noticeably, air quality improved, and local satisfaction polls climbed above 90 percent within a few years.

Some critics worry about emergency vehicles or rainy weather. Automated retractable bollards solve emergency access in seconds, and covered arcades or frequent electric shuttles handle bad weather.

While small adjustments are needed during the first few months so delivery drivers learn new schedules, the long-term payoff of a calm, walkable historic core easily outweighs temporary disruption.`,
  },
  {
    studentName: "O'Connor, Sean",
    studentId: "482926",
    filename: "oconnorsean_482926_991217_cars_policy.txt",
    rawText: `Name: Sean O'Connor
Student ID: 482926

I don't think cities should ban private cars downtown because honestly most people just prefer driving. In my hometown, the downtown is already struggling with empty storefronts, and if the mayor banned cars tomorrow nobody would bother going down there anymore. People have busy schedules and taking the bus takes twice as long as driving.

Also, what about winter? Nobody wants to walk six blocks in sleet just to pick up takeout or visit a dentist. Politicians who push car bans usually live in expensive apartments right downtown and don't understand how normal commuters live.

Sure, traffic can be annoying during rush hour, and pollution is bad, but electric cars are already fixing the pollution part without forcing everyone onto crowded trains. Cities should focus on fixing potholes and building cheaper parking decks instead of punishing drivers.`,
  },
  {
    studentName: "Patel, Ananya",
    studentId: "482927",
    filename: "patelananya_482927_991218_downtown_core.docx",
    rawText: `Author: Ananya Patel
Student ID: 482927

Cities should remove private cars from historic cores on a tiered network—full pedestrianization on narrow retail spines, transit-and-paratransit priority on connector avenues—because climate adaptation now makes asphalt reduction urgent, not merely aesthetic.

Historic downtowns suffer acute urban heat-island effects where dark pavement and engine waste heat raise summer street temperatures by 4 to 7 degrees Fahrenheit above surrounding parks. Replacing two travel lanes and curb parking with permeable stone, bioswales, and street trees reduces both peak summer heat and stormwater flooding, as Paris demonstrated across its Rue aux Ecoles program.

The sharpest trade-off is emergency freight and regional hospital access when a historic core sits beside major medical or civic institutions. Tiered corridors solve this: emergency and ADA vehicles retain dedicated curb lanes on collector streets while purely commercial side-streets go fully car-free.

Clinging to private car dominance in dense historic fabric traps cities with hotter summers, flooded basements, and noisy plazas. Tiered car-free cores deliver climate resilience without breaking essential access.`,
  },
  {
    studentName: "Quinn, Rachel",
    studentId: "482928",
    filename: "quinnrachel_482928_991219_urban_essay.pdf",
    rawText: `Name: Rachel Quinn
ID: 482928

Historic downtown cores should remain open to private cars only via strict reservation-based access rather than either free-for-all driving or a total ban. Most urban congestion occurs in predictable two-hour peaks; during off-peak evenings or rainy Tuesdays, historic streets can easily absorb light private traffic without gridlock.

A digital permit cap—similar to how national parks now manage Yosemite Valley entries—lets cities set a hard hourly ceiling on vehicles entering the historic zone. Once the cap is hit, non-exempt drivers are routed to perimeter garages connected by five-minute shuttles.

Critics might complain that booking a permit to drive downtown adds friction. That friction is the point: it filters out casual cruising for parking while preserving access for a family visiting an elderly relative or picking up bulky goods.

Smart caps beat blunt bans by matching street load to physical capacity in real time.`,
  },
  {
    studentName: "Rossi, Marco",
    studentId: "482929",
    filename: "rossimarco_482929_991220_historic_core.docx",
    rawText: `Student: Marco Rossi
Student ID: 482929

Banning private cars in historic downtowns is one of the highest-return civic investments a city can make, provided it is accompanied by honest measurement of retail turnover rather than parking counts. For decades, city councils equated "empty curb spaces" with "healthy business," ignoring that a single parked car blocks visibility and serves at most two shoppers for hours.

In Copenhagen's gradual pedestrianization of Stroget starting in 1962, merchants famously protested that "we are Danes, not Italians—nobody will sit outdoors in this climate." Yet over forty years, pedestrian street space quadrupled, winter outdoor dining thrived with blankets and heaters, and downtown retail outperformed car-dependent competitors.

The real obstacle is transition pain: during the first six to twelve months of construction and rerouting, shop revenues can dip 5 to 10 percent. Municipalities should budget a temporary merchant stabilization fund and fast-track permitting for sidewalk cafes so local owners bridge the gap.

Once residents experience a quiet historic plaza, almost no city ever votes to give it back to traffic.`,
  },
  {
    studentName: "Santos, Gabriel",
    studentId: "482930",
    filename: "santosgabriel_482930_991221_essay_cars.txt",
    rawText: `Name: Gabriel Santos
ID: 482930

Banning cars downtown is an interesting idea that lots of European cities do, and it makes cities look prettier and have less air pollution. Cars definitely cause traffic and make it harder to bike safely.

However, in the United States most cities grew up around cars so it is way harder to change everything now. People live far from downtown and trains don't go everywhere. If you ban cars, traffic might just move to other neighborhoods and make people mad.

On the other hand, maybe if there were better buses and bike lanes people wouldn't mind as much. Restaurants could put more tables outside and tourists would probably like taking photos on car-free streets.

So overall, banning private cars could work in some historic downtowns if they have good public transit, but in other cities it might cause too many problems for commuters and store owners.`,
  },
  {
    studentName: "Tanaka, Kenji",
    studentId: "482931",
    filename: "tanakakenji_482931_991222_downtown_policy.docx",
    rawText: `Author: Kenji Tanaka
Student ID: 482931

Cities should ban private cars from historic downtown cores during daylight and evening hours while converting underused downtown office garages into perimeter logistics and mobility hubs. The debate over car-free cores often stalls because planners treat parking garages as sunk liabilities rather than transition infrastructure.

Tokyo's Ginza district demonstrates the power of scheduled pedestrianization: its "Hokosha Tengoku" (Pedestrian Paradise) closes Chuo-dori to all vehicles on weekend afternoons, instantly turning an eight-lane arterial into a calm civic promenade while maintaining full weekday freight logistics. Scaling that model to seven days inside narrow historic grids—while retaining 5 AM to 9 AM delivery windows—captures both cultural vitality and supply-chain reliability.

Critics warn that small contractors—electricians, HVAC technicians, caterers—cannot run businesses off a 9 AM delivery curfew. A commercial service-vehicle transponder solves this cleanly, separating necessary tradespeople from single-occupancy commuter cars.

Precision beats ideology: remove private commuting from historic pavement, protect skilled trades and ADA access, and let downtown streets breathe again.`,
  },
  {
    studentName: "Umar, Zainab",
    studentId: "482932",
    filename: "umarzainab_482932_991223_urban_core.pdf",
    rawText: `Name: Zainab Umar
Student ID: 482932

Historic downtown cores should exclude private cars only after a city meets three binding readiness benchmarks: ten-minute transit headways on all feeder lines, full ADA curb-ramp compliance across the district, and dedicated off-street freight bays within 150 meters of every commercial block.

Without objective preconditions, car bans become symbolic gestures that shift burden onto the least mobile residents. When cities close streets prematurely, delivery vans double-park in bike lanes, paratransit rides suffer 20-minute detours, and low-income workers commuting from underserved outer rings lose reliable access to downtown service jobs.

Supporters of immediate bans argue that waiting for perfect transit guarantees nothing ever happens. Yet setting explicit, public 24-month benchmarks actually accelerates transit funding because merchants and commuters can see the exact sequence of improvements before bollards go up.

Car-free historic cores are the right destination, but sequencing determines whether the policy builds equity or breeds backlash.`,
  },
  {
    studentName: "Vance, Claire",
    studentId: "482933",
    filename: "vanceclaire_482933_991224_essay_final.docx",
    rawText: `Student: Claire Vance
ID: 482933

Cities should remove private cars from historic cores because the hidden public subsidy for urban driving dwarfs any transition cost. Every downtown curb lane devoted to free or underpriced parking represents prime municipal real estate surrendered to storing idle private property 95 percent of the day.

In Ghent, Pontevedra, and Strasbourg, reclaiming central street space for tramways and pedestrians raised nearby property values, cut municipal road-resurfacing costs (since heavy vehicles cause exponentially more pavement wear than foot traffic), and reduced emergency room admissions from vehicle collisions.

The strongest counterargument is regional equity: suburban taxpayers who help fund metropolitan roads resent being excluded from the historic core. Offering free park-and-ride tram tickets bundled with perimeter garage fees—and keeping the historic center free to enter on foot—ensures regional visitors gain a better downtown experience rather than losing access.

Subsidizing private cars inside historic districts is fiscally irrational. Reclaiming those streets pays for itself in safety, retail vitality, and lower maintenance.`,
  },
  {
    studentName: "Williams, Noah",
    studentId: "482934",
    filename: "williamsnoah_482934_991225_downtown_cars.txt",
    rawText: `Name: Noah Williams
Student ID: 482934

Historic downtowns should ban private cars on core commercial blocks, paired with free circulator micro-buses and dedicated loading alleys. Walking through a car-free historic street changes how people actually use a city: conversations replace engine rumble, children walk without clutching a parent's hand, and spontaneous encounters with neighbors multiply.

Empirical surveys from Madrid, Oslo, and Zurich confirm that after initial skepticism, majorities of both residents and merchants oppose reversing car-free zones once installed. Retail survival hinges on dwell time—how long people linger and browse—and pedestrians linger far longer on shaded, quiet streets than beside idling tailpipes.

Accessibility remains the non-negotiable constraint. Cities must embed tactile paving for blind pedestrians, maintain smooth flush surfaces for wheelchair users rather than punishing cobblestones, and allow registered paratransit vehicles direct curb access at all hours.

Historic cores are a city's shared living room. Treating them as highway cut-throughs wastes their highest civic and economic value.`,
  },
];

export function getDemoSubmissions(): SubmissionRecord[] {
  const built: SubmissionRecord[] = RAW_DEMO_ESSAYS.map((item, idx) => {
    const { cleanedText, strippedHeaders } = stripIdentifyingInfo(
      item.rawText,
      { studentName: item.studentName, studentId: item.studentId }
    );
    const wordCount = cleanedText.split(/\s+/).filter(Boolean).length;
    return {
      externalKey: `demo-${String(idx + 1).padStart(2, "0")}`,
      originalFilename: item.filename,
      studentName: item.studentName,
      studentId: item.studentId,
      alphabeticalRank: idx + 1,
      cleanedText,
      strippedHeaders,
      wordCount,
    };
  });
  return assignAlphabeticalRanks(built);
}
