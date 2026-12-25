// The field guide's text: every animal she can meet, every shell and tooth she can find, every hitchhiker she
// can carry. One true line each. Names and lines are display copy: no closing period, no em dashes.
//
// `art` says what the book's studio photographs for the plate (see studio.js):
//   ['sea', mesh, file, view, front?]   the sea life kit    ['food', type, variant]   the reef kit, as the food draws it
//   ['jelly', kind, top?]       the drifters kit            ['actor', which, clip]    the rigged gull and ghost crab
//   (front, top: frame only that share of it, from the nose back or from the top down: whip tails, long tentacles)
//   ['turtle', species id]      her own kind                ['angler']                the anglerfish of the escarpment
//   ['prop', name]              the beach kit               ['landmark', file]        a scanned shell
//   ['tooth', kind]             a fossil tooth              ['wear', id]              a hitchhiker
//   ['shore', id]               a whole shell of the tide line (world/shells.js)
//   ['deep', id]                one of those that come out of the dark at the drop (creatures/deep.js) [deep]
// `r` is how near (world units, before her own size is added) an animal has to come to count as met.

const sm = 9, lg = 14, sh = 18, huge = 42;

export const GROUPS = [
  { id: 'sand', name: 'On the sand' },
  { id: 'kind', name: 'Her own kind' },
  { id: 'reef', name: 'Reef fish' },
  { id: 'big', name: 'Big fish' },
  { id: 'rays', name: 'Sharks and rays' },
  { id: 'mammals', name: 'Mammals' },
  { id: 'drift', name: 'Drifters' },
  { id: 'small', name: 'Small company' },
  { id: 'deep', name: 'The deep' },
];

export const CREATURES = [
  // ---- on the sand
  { id: 'gull', group: 'sand', name: 'Laughing gull', latin: 'Leucophaeus atricilla', r: 16, art: ['actor', 'gull', 'stand'],
    line: 'Named for its call, a rising ha ha ha. At first light it hunts the tide line' },
  { id: 'ghost_crab', group: 'sand', name: 'Atlantic ghost crab', latin: 'Ocypode quadrata', r: 5, art: ['actor', 'crab', 'idle'],
    line: 'Pale as dry sand and quick on its toes. It takes hatchlings on their way to the sea' },

  // ---- her own kind
  { id: 'turtle_loggerhead', group: 'kind', name: 'Loggerhead', latin: 'Caretta caretta', r: 5, art: ['turtle', 'loggerhead'],
    line: "Florida's beaches hold one of the largest gatherings of nesting loggerheads on Earth" },
  { id: 'turtle_green', group: 'kind', name: 'Green turtle', latin: 'Chelonia mydas', r: 5, art: ['turtle', 'green'],
    line: 'The only sea turtle that grazes once it is grown. Seagrass meadows are its pasture' },
  { id: 'turtle_leatherback', group: 'kind', name: 'Leatherback', latin: 'Dermochelys coriacea', r: 5, art: ['turtle', 'leatherback'],
    line: 'No hard shell, only leathery skin over seven ridges. The largest turtle alive' },
  { id: 'turtle_hawksbill', group: 'kind', name: 'Hawksbill', latin: 'Eretmochelys imbricata', r: 5, art: ['turtle', 'hawksbill'],
    line: 'A narrow beak made for reaching into the reef. It lives mostly on sponges' },
  { id: 'turtle_kemps', group: 'kind', name: "Kemp's ridley", latin: 'Lepidochelys kempii', r: 5, art: ['turtle', 'kemps'],
    line: 'The smallest sea turtle. Nearly all of them nest on one stretch of Mexican coast, by day' },

  // ---- reef fish
  { id: 'sergeant_major', group: 'reef', name: 'Sergeant major', latin: 'Abudefduf saxatilis', r: sm, art: ['sea', 'fish_sergeant_major', 'fish_small', 'side'],
    line: "Five dark bars like a sergeant's stripes. The male guards the eggs" },
  { id: 'yellowtail_snapper', group: 'reef', name: 'Yellowtail snapper', latin: 'Ocyurus chrysurus', r: sm, art: ['sea', 'fish_yellowtail_snapper', 'fish_small', 'side'],
    line: 'One yellow stripe from nose to forked yellow tail. Seldom far from a reef' },
  { id: 'french_grunt', group: 'reef', name: 'French grunt', latin: 'Haemulon flavolineatum', r: sm, art: ['sea', 'fish_french_grunt', 'fish_small', 'side'],
    line: 'Grunts grind the teeth in their throats to make the sound they are named for' },
  { id: 'blue_tang', group: 'reef', name: 'Blue tang', latin: 'Acanthurus coeruleus', r: sm, art: ['sea', 'fish_blue_tang', 'fish_small', 'side'],
    line: 'Yellow when young, blue when grown. A blade folds flat at the base of its tail' },
  { id: 'stoplight_parrotfish', group: 'reef', name: 'Stoplight parrotfish', latin: 'Sparisoma viride', r: sm, art: ['sea', 'fish_stoplight_parrotfish', 'fish_small', 'side'],
    line: 'It scrapes algae from rock with a beak of fused teeth. What comes out the other end is sand' },
  { id: 'queen_angelfish', group: 'reef', name: 'Queen angelfish', latin: 'Holacanthus ciliaris', r: sm, art: ['sea', 'fish_queen_angelfish', 'fish_small', 'side'],
    line: 'Named for the dark, blue ringed crown on its forehead' },
  { id: 'spadefish', group: 'reef', name: 'Atlantic spadefish', latin: 'Chaetodipterus faber', r: sm, art: ['sea', 'fish_spadefish', 'fish_small', 'side'],
    line: 'Barred silver discs that school around wrecks, buoys and pilings' },
  { id: 'lookdown', group: 'reef', name: 'Lookdown', latin: 'Selene vomer', r: sm, art: ['sea', 'fish_lookdown', 'fish_small', 'side'],
    line: 'Flat as a blade and bright as a mirror. The steep forehead gives it its name' },
  { id: 'pinfish', group: 'reef', name: 'Pinfish', latin: 'Lagodon rhomboides', r: sm, art: ['sea', 'fish_pinfish', 'fish_small', 'side'],
    line: 'Named for the sharp spines of its back fin. The seagrass beds are full of them' },
  { id: 'hogfish', group: 'reef', name: 'Hogfish', latin: 'Lachnolaimus maximus', r: sm, art: ['sea', 'fish_hogfish', 'fish_reef', 'side'],
    line: 'It roots in the sand with that long snout. All are born female, and the biggest turns male' },
  { id: 'blue_angelfish', group: 'reef', name: 'Blue angelfish', latin: 'Holacanthus bermudensis', r: sm, art: ['sea', 'fish_blue_angelfish', 'fish_reef', 'side'],
    line: 'Like the queen but without the crown. They go about in pairs' },
  { id: 'rock_beauty', group: 'reef', name: 'Rock beauty', latin: 'Holacanthus tricolor', r: sm, art: ['sea', 'fish_rock_beauty', 'fish_reef', 'side'],
    line: 'Half gold, half night. It lives on sponges and never strays far from its own rock' },
  { id: 'queen_triggerfish', group: 'reef', name: 'Queen triggerfish', latin: 'Balistes vetula', r: sm, art: ['sea', 'fish_queen_triggerfish', 'fish_reef', 'side'],
    line: 'It locks a spine upright to wedge itself in a hole, and blows urchins over to eat them' },
  { id: 'porkfish', group: 'reef', name: 'Porkfish', latin: 'Anisotremus virginicus', r: sm, art: ['sea', 'fish_porkfish', 'fish_reef', 'side'],
    line: 'A grunt in gold lines. The young ones pick bigger fish clean' },
  { id: 'spotfin_butterflyfish', group: 'reef', name: 'Spotfin butterflyfish', latin: 'Chaetodon ocellatus', r: sm, art: ['sea', 'fish_spotfin_butterflyfish', 'fish_reef', 'side'],
    line: 'The black bar hides its eye. Where there is one, look for the other' },
  { id: 'scrawled_cowfish', group: 'reef', name: 'Scrawled cowfish', latin: 'Acanthostracion quadricornis', r: sm, art: ['sea', 'fish_scrawled_cowfish', 'fish_reef', 'side'],
    line: 'A box of bone with two horns over the eyes. Only the fins, the eyes and the mouth can move' },
  { id: 'sardine', group: 'reef', name: 'Scaled sardine', latin: 'Harengula jaguana', r: sm, art: ['sea', 'fish_scaled_sardine', 'fish_small', 'side'],
    line: 'Baitfish. Thousands move as one body, and nearly everything bigger eats them' },
  { id: 'green_moray', group: 'reef', name: 'Green moray', latin: 'Gymnothorax funebris', r: sm, art: ['sea', 'eel_green_moray', 'fish_large', 'side'],
    line: 'Dark skin under a coat of yellow slime makes the green. The gaping mouth is only breathing' },

  // ---- big fish
  { id: 'barracuda', group: 'big', name: 'Great barracuda', latin: 'Sphyraena barracuda', r: lg, art: ['sea', 'fish_barracuda', 'fish_large', 'side'],
    line: 'It hangs still and watches, then strikes in one burst' },
  { id: 'tarpon', group: 'big', name: 'Tarpon', latin: 'Megalops atlanticus', r: lg, art: ['sea', 'fish_tarpon', 'fish_large', 'side'],
    line: 'The silver king. It can gulp air at the surface, so it lives where other fish cannot' },
  { id: 'snook', group: 'big', name: 'Common snook', latin: 'Centropomus undecimalis', r: lg, art: ['sea', 'fish_snook', 'fish_large', 'side'],
    line: 'A black line runs down each side. Every snook starts life male, and some become female' },
  { id: 'goliath_grouper', group: 'big', name: 'Goliath grouper', latin: 'Epinephelus itajara', r: lg, art: ['sea', 'fish_goliath_grouper', 'fish_large', 'side'],
    line: 'The largest grouper in the Atlantic. It can outweigh three grown men, and it loves a wreck' },
  { id: 'mahi', group: 'big', name: 'Mahi-mahi', latin: 'Coryphaena hippurus', r: lg, art: ['sea', 'fish_mahi', 'fish_large', 'side'],
    line: 'Gold, green and blue, and one of the fastest growing fish in the sea. It hunts under the weed' },

  // ---- sharks and rays
  { id: 'blacktip', group: 'rays', name: 'Blacktip shark', latin: 'Carcharhinus limbatus', r: sh, art: ['sea', 'shark_blacktip', 'sharks', 'side'],
    line: 'Black tips on its fins. Chasing fish, it sometimes leaps clear of the water, spinning' },
  { id: 'bull', group: 'rays', name: 'Bull shark', latin: 'Carcharhinus leucas', r: sh, art: ['sea', 'shark_bull', 'sharks', 'side'],
    line: 'Heavy and blunt, and able to swim far up rivers into fresh water' },
  { id: 'tiger', group: 'rays', name: 'Tiger shark', latin: 'Galeocerdo cuvier', r: 22, art: ['sea', 'shark_tiger', 'sharks', 'side'],
    line: "Striped when young. Its notched teeth can cut through a sea turtle's shell" },
  { id: 'nurse', group: 'rays', name: 'Nurse shark', latin: 'Ginglymostoma cirratum', r: lg, art: ['sea', 'shark_nurse', 'sharks', 'side'],
    line: 'It rests on the bottom by day, pumping water over its gills so it never has to swim to breathe' },
  { id: 'sixgill', group: 'rays', name: 'Bluntnose sixgill shark', latin: 'Hexanchus griseus', r: 22, art: ['sea', 'shark_sixgill', 'sharks', 'side'],
    line: 'Six gill slits where most sharks have five. It keeps to the deep and the dark' },
  { id: 'whale_shark', group: 'rays', name: 'Whale shark', latin: 'Rhincodon typus', r: huge, art: ['sea', 'shark_whale', 'sharks', 'side'],
    line: 'The largest fish alive, and it eats plankton' },
  { id: 'southern_stingray', group: 'rays', name: 'Southern stingray', latin: 'Hypanus americanus', r: sm, art: ['sea', 'ray_southern_stingray', 'fish_large', 'top', 0.56],
    line: 'It lies under a dusting of sand with only its eyes showing' },
  { id: 'cownose', group: 'rays', name: 'Cownose ray', latin: 'Rhinoptera bonasus', r: lg, art: ['sea', 'ray_cownose', 'fish_large', 'top', 0.6],
    line: 'They travel in schools, sometimes thousands together, wingtips breaking the surface' },
  { id: 'spotted_eagle_ray', group: 'rays', name: 'Spotted eagle ray', latin: 'Aetobatus narinari', r: lg, art: ['sea', 'ray_spotted_eagle', 'fish_reef', 'top', 0.4],
    line: 'No two wear the same spots. It digs for clams with its snout and now and then leaps clear of the sea' },
  { id: 'manta', group: 'rays', name: 'Giant manta ray', latin: 'Mobula birostris', r: 30, art: ['sea', 'ray_manta', 'fish_large', 'top', 0.66],
    line: 'The widest ray in the sea, as much as seven meters across. It filters plankton and has no sting' },

  // ---- mammals
  { id: 'dolphin', group: 'mammals', name: 'Bottlenose dolphin', latin: 'Tursiops truncatus', r: 24, art: ['sea', 'dolphin_bottlenose', 'mammals', 'side'],
    line: "Sarasota Bay's dolphins have been studied since 1970, one generation after another" },
  { id: 'manatee', group: 'mammals', name: 'West Indian manatee', latin: 'Trichechus manatus', r: lg, art: ['sea', 'manatee', 'mammals', 'side'],
    line: 'A slow grazer of seagrass that comes up to breathe every few minutes. Its nearest living kin are elephants' },
  { id: 'rices_whale', group: 'mammals', name: "Rice's whale", latin: 'Balaenoptera ricei', r: 55, art: ['sea', 'whale_rices', 'mammals', 'side'],
    line: 'It lives only in the Gulf of Mexico. About fifty are left' },

  // ---- drifters
  { id: 'jelly_moon', group: 'drift', name: 'Moon jelly', latin: 'Aurelia aurita', r: 7, art: ['jelly', 'moon'],
    line: 'Four pale rings show through the bell. Its sting is too weak to trouble a turtle' },
  { id: 'jelly_cannonball', group: 'drift', name: 'Cannonball jelly', latin: 'Stomolophus meleagris', r: 7, art: ['jelly', 'cannonball'],
    line: 'The round golden one she can eat: a snack for most turtles, a meal for a leatherback' },
  { id: 'jelly_nettle', group: 'drift', name: 'Sea nettle', latin: 'Chrysaora', r: 8, art: ['jelly', 'nettle', 0.5],
    line: 'Long trailing tentacles that sting. A leatherback eats them anyway' },
  { id: 'jelly_comb', group: 'drift', name: 'Comb jelly', latin: 'Mnemiopsis leidyi', r: 5, art: ['jelly', 'comb'],
    line: 'Not a jellyfish. Eight rows of beating combs scatter the light into moving rainbows' },
  { id: 'jelly_salp', group: 'drift', name: 'Salp', latin: 'family Salpidae', r: 6, art: ['jelly', 'salp'],
    line: 'A clear barrel that pumps water through itself to swim and to eat. Distant kin of animals with backbones' },
  { id: 'jelly_manowar', group: 'drift', name: "Portuguese man o' war", latin: 'Physalia physalis', r: 9, art: ['jelly', 'manowar', 0.38],
    line: 'Not one animal but a colony, sailing on a gas float. Its tentacles sting long after it washes ashore' },

  // ---- small company
  { id: 'crab_blue', group: 'small', name: 'Blue crab', latin: 'Callinectes sapidus', r: 4.5, art: ['food', 'crab', 'crab_blue'],
    line: 'Its name means beautiful swimmer. The last pair of legs are paddles' },
  { id: 'sargassum_crab', group: 'small', name: 'Sargassum crab', latin: 'Portunus sayi', r: 4.5, art: ['food', 'crab', 'sargassum_crab'],
    line: 'Gold and brown like the weed it rarely leaves, and hard to see until it moves' },
  { id: 'shrimp_pink', group: 'small', name: 'Pink shrimp', latin: 'Farfantepenaeus duorarum', r: 4.5, art: ['food', 'shrimp', 'shrimp_pink'],
    line: 'It hides in the sand by day and comes out to feed at night' },
  { id: 'conch_queen', group: 'small', name: 'Queen conch', latin: 'Aliger gigas', r: 4.5, art: ['food', 'conch', 'conch_queen'],
    line: 'The big pink lipped conch of the Caribbean. It takes about four years to grow its flared lip' },
  { id: 'conch_fighting', group: 'small', name: 'Florida fighting conch', latin: 'Strombus alatus', r: 4.5, art: ['food', 'conch', 'conch_fighting'],
    line: 'A live one peers out on two eye stalks and vaults along on its clawed foot' },
  { id: 'sponge_tube_yellow', group: 'small', name: 'Yellow tube sponge', latin: 'Aplysina fistularis', r: 4.5, art: ['food', 'sponge', 'sponge_tube_yellow'],
    line: 'An animal, though it never moves. It feeds on what it filters from the water it pumps through its tubes' },
  { id: 'sponge_vase_azure', group: 'small', name: 'Azure vase sponge', latin: 'Callyspongia plicifera', r: 4.5, art: ['food', 'sponge', 'sponge_vase_azure'],
    line: 'A ridged vase, pink to violet blue. Small fish and brittle stars shelter inside' },
  { id: 'tunicate', group: 'small', name: 'Sea squirt', latin: 'class Ascidiacea', r: 4.5, art: ['food', 'squirt', 'tunicate_cluster'],
    line: 'It starts life as a swimming larva with a nerve cord, then glues itself down for good' },

  // ---- the deep
  { id: 'lanternfish', group: 'deep', name: 'Lanternfish', latin: 'family Myctophidae', r: 7, art: ['sea', 'fish_lanternfish', 'fish_small', 'side'],
    line: 'Rows of small lights along its belly. Every night they rise toward the surface to feed' },
  { id: 'anglerfish', group: 'deep', name: 'Deep sea anglerfish', latin: 'suborder Ceratioidei', r: 12, art: ['angler'],
    line: 'The light on her lure is made by bacteria that live in it. Only the females carry one' },
  // [deep] (met by seeing them: creatures/deep.js says when)
  { id: 'deep_gulper', group: 'deep', name: 'Gulper eel', latin: 'Eurypharynx pelecanoides', r: 0, art: ['deep', 'gulper'],
    line: 'Mostly mouth. It opens like an umbrella, and the light at the tip of its tail may be bait' },
  { id: 'deep_goblin', group: 'deep', name: 'Goblin shark', latin: 'Mitsukurina owstoni', r: 0, art: ['deep', 'goblin'],
    line: 'Its jaws shoot forward to catch what it cannot chase. Its family is older than most of the ocean floor' },
  { id: 'deep_squid', group: 'deep', name: 'Giant squid', latin: 'Architeuthis dux', r: 0, art: ['deep', 'squid'],
    line: 'Eyes as large as dinner plates, made to see a sperm whale coming. Nobody filmed one alive in the deep before 2012' },
  { id: 'deep_siphon', group: 'deep', name: 'Giant siphonophore', latin: 'Praya dubia', r: 0, art: ['deep', 'siphon'],
    line: 'Thousands of small animals on one stem, longer than a blue whale. Each has its own job' },
  { id: 'deep_legend', group: 'deep', name: "A sailors' tale", latin: 'no name, and no picture of all of it', r: 0, art: ['deep', 'legend'],
    line: 'They say the lights go out when it passes. They say it looked back' },
];

// what the sea's own names for things map to in the guide
export const JELLY_ID = { moon: 'jelly_moon', cannonball: 'jelly_cannonball', nettle: 'jelly_nettle', comb: 'jelly_comb', salp: 'jelly_salp', manowar: 'jelly_manowar' };
export const FOOD_ID = {
  crab_blue: 'crab_blue', sargassum_crab: 'sargassum_crab', shrimp_pink: 'shrimp_pink', conch_queen: 'conch_queen', conch_fighting: 'conch_fighting',
  sponge_tube_yellow: 'sponge_tube_yellow', sponge_vase_azure: 'sponge_vase_azure', tunicate_cluster: 'tunicate', salp_chain: 'jelly_salp', jelly_cannonball: 'jelly_cannonball',
};

// ---------------------------------------------------------------- shells and beach finds
// `from`: the names the beach knows them by (scattered kit shells in debris.js, scanned landmarks)
export const SHELLS = [
  { id: 'coquina', name: 'Coquina', latin: 'Donax variabilis', from: ['shell_coquina_a', 'shell_coquina_b'], art: ['prop', 'shell_coquina_b'],
    line: 'No two are colored alike. Alive, they dig back into the sand after every wave' },
  { id: 'jingle', name: 'Common jingle', latin: 'Anomia simplex', from: ['shell_jingle'], art: ['prop', 'shell_jingle'],
    line: 'Thin enough to let the light through. A handful shaken together jingles' },
  { id: 'cockle', name: 'Atlantic giant cockle', latin: 'Dinocardium robustum', from: ['shell_cockle'], art: ['landmark', 'shell_cockle'],
    line: 'The biggest cockle on these beaches. Two closed valves make the shape of a heart' },
  { id: 'scallop', name: 'Calico scallop', latin: 'Argopecten gibbus', from: ['shell_scallop', 'shell_scallop_b'], art: ['landmark', 'shell_scallop'],
    line: 'Splashed with pink, red and purple. A live scallop swims by clapping its shell' },
  { id: 'auger', name: 'Eastern auger', latin: 'Terebra dislocata', from: ['shell_auger'], art: ['prop', 'shell_auger'],
    line: 'A slender spire. The living snail hunts worms under the sand' },
  { id: 'olive', name: 'Lettered olive', latin: 'Oliva sayana', from: ['shell_olive'], art: ['landmark', 'shell_olive'],
    line: 'Kept glossy by the snail that wraps it, and marked with what look like letters' },
  { id: 'whelk', name: 'Lightning whelk', latin: 'Sinistrofulgur perversum', from: ['shell_whelk'], art: ['prop', 'shell_whelk'],
    line: 'It opens to the left. Nearly every other snail shell opens to the right' },
  { id: 'fighting_conch', name: 'Florida fighting conch', latin: 'Strombus alatus', from: ['shell_conch'], art: ['prop', 'shell_conch'],
    line: 'A grazer of algae. Picked up alive, it kicks hard with its clawed foot' },
  { id: 'sand_dollar', name: 'Keyhole sand dollar', latin: 'Mellita quinquiesperforata', from: ['sand_dollar', 'shell_sand_dollar'], art: ['landmark', 'shell_sand_dollar'],
    line: 'A flat sea urchin with five slots. Alive it wears a velvet of tiny spines. The white ones are bare skeletons' },
  { id: 'crown_conch', name: 'Crown conch', latin: 'Melongena corona', from: ['shell_crown_conch'], art: ['landmark', 'shell_crown_conch'],
    line: 'A ring of spines crowns each whorl. It hunts oysters and clams in the bays' },
  { id: 'junonia', name: 'Junonia', latin: 'Scaphella junonia', from: ['shell_junonia'], art: ['landmark', 'shell_junonia'],
    line: 'Cream with rows of brown spots. It lives in deep water, so a whole one on the sand is a rare prize' },
  { id: 'sea_star', name: 'Sea star', latin: 'class Asteroidea', from: ['shell_starfish'], art: ['landmark', 'shell_starfish'],
    line: 'No brain and no blood. It walks on hundreds of tube feet and can regrow an arm' },
  { id: 'sea_biscuit', name: 'Sea biscuit', latin: 'Clypeaster rosaceus', from: ['shell_sea_biscuit'], art: ['landmark', 'shell_sea_biscuit'],
    line: 'A puffed up cousin of the sand dollar, with five petals printed on its back' },
  { id: 'thorny_oyster', name: 'Atlantic thorny oyster', latin: 'Spondylus americanus', from: ['shell_thorny_oyster'], art: ['landmark', 'shell_thorny_oyster'],
    line: 'It grows cemented to reefs and wrecks offshore, spines and all' },
  { id: 'horseshoe_crab', name: 'Horseshoe crab', latin: 'Limulus polyphemus', from: ['horseshoe_crab'], art: ['landmark', 'horseshoe_crab'],
    line: 'Not a crab. Its nearest kin are spiders and scorpions, and its kind is older than the dinosaurs' },
  // the whole shells of the tide line (world/shells.js lays them). shore: how often; cm: real length; w: how often among its like
  { id: 'kittens_paw', name: "Kitten's paw", latin: 'Plicatula gibbosa', from: [], art: ['shore', 'kittens_paw'], shore: 'common', cm: 3, w: 24,
    line: 'Small, and folded like toes. One half stays cemented to a rock, the other washes ashore' },
  { id: 'rose_petal_tellin', name: 'Rose petal tellin', latin: 'Eurytellina lineata', from: [], art: ['shore', 'rose_petal_tellin'], shore: 'common', cm: 3.4, w: 22,
    line: 'Thin, pink and shining. The living clam lies on its side under the sand and breathes through a long straw' },
  { id: 'shark_eye', name: 'Shark eye', latin: 'Neverita duplicata', from: [], art: ['shore', 'shark_eye'], shore: 'common', cm: 4.4, w: 20,
    line: 'A moon snail with a dark eye at the middle. It drills a neat round hole in a clam and eats it through that' },
  { id: 'banded_tulip', name: 'Banded tulip', latin: 'Cinctura hunteria', from: [], art: ['shore', 'banded_tulip'], shore: 'common', cm: 6.2, w: 18,
    line: 'Fine dark lines wound around clouds of gray and peach. The living snail hunts other snails' },
  { id: 'sunray_venus', name: 'Sunray venus', latin: 'Macrocallista nimbosa', from: [], art: ['shore', 'sunray_venus'], shore: 'common', cm: 8, w: 16,
    line: 'Polished like porcelain. The clam lays down its rays from the hinge outward as it grows' },
  { id: 'lace_murex', name: 'Lace murex', latin: 'Chicoreus florifer', from: [], art: ['shore', 'lace_murex'], shore: 'uncommon', cm: 5.6, w: 10,
    line: 'It builds a row of frills, rests, and builds the next one a third of a turn further on' },
  { id: 'alphabet_cone', name: 'Alphabet cone', latin: 'Conus spurius', from: [], art: ['shore', 'alphabet_cone'], shore: 'uncommon', cm: 5.4, w: 10,
    line: 'Rows of orange marks like letters. The living snail hunts worms with a tooth like a tiny harpoon' },
  { id: 'angel_wing', name: 'Angel wing', latin: 'Cyrtopleura costata', from: [], art: ['shore', 'angel_wing'], shore: 'uncommon', cm: 9.5, w: 9,
    line: 'It lives deep in the mud and never comes up. A pair still joined seldom reaches the sand' },
  { id: 'horse_conch', name: 'Horse conch', latin: 'Triplofusus giganteus', from: [], art: ['shore', 'horse_conch'], shore: 'rare', cm: 12, w: 1,
    line: "Florida's state shell. The largest snail in North American waters, up to two feet long" },
  { id: 'lions_paw', name: "Lion's paw", latin: 'Nodipecten fragosus', from: [], art: ['shore', 'lions_paw'], shore: 'rare', cm: 9.5, w: 1,
    line: 'A great scallop with hollow knuckles on its ribs. The one every collector here hopes to find' },
];

// ---------------------------------------------------------------- fossil shark teeth (Venice, Florida)
// w: how often one turns up along the wrack line; cm: real length. The megalodon tooth is the rare one.
export const TEETH = [
  { id: 'sand_tiger', name: 'Sand tiger tooth', latin: 'Carcharias taurus', w: 30, cm: 2.6, art: ['tooth', 'sand_tiger'],
    line: 'A long narrow dagger with a small cusp at each side, made for holding slippery fish',
    toast: 'Sand tiger tooth. A dagger for holding slippery fish' },
  { id: 'lemon', name: 'Lemon shark tooth', latin: 'Negaprion brevirostris', w: 26, cm: 2.0, art: ['tooth', 'lemon'],
    line: 'A narrow smooth blade standing on a wide flat root, like a letter T upside down',
    toast: 'Lemon shark tooth. A smooth blade on a wide flat root' },
  { id: 'bull', name: 'Bull shark tooth', latin: 'Carcharhinus leucas', w: 24, cm: 2.2, art: ['tooth', 'bull'],
    line: 'A broad triangle with a saw edge. Bull sharks still swim off this beach',
    toast: 'Bull shark tooth. A broad triangle with a saw edge' },
  { id: 'tiger', name: 'Tiger shark tooth', latin: 'Galeocerdo cuvier', w: 20, cm: 2.4, art: ['tooth', 'tiger'],
    line: 'Curved, notched and saw edged, a shape that can cut through turtle shell',
    toast: 'Tiger shark tooth. Curved, notched and saw edged' },
  { id: 'megalodon', name: 'Megalodon tooth', latin: 'Otodus megalodon', w: 0, cm: 6.5, rare: true, art: ['tooth', 'megalodon'],
    line: 'A tooth of the largest shark that ever lived, gone more than three million years. This is a small one, chipped at the edge: the biggest could cover a hand',
    toast: 'A megalodon tooth. The largest shark that ever lived' },
];
export const TEETH_NOTE = 'Venice, a few miles down this coast, calls itself the shark tooth capital of the world. The teeth are fossils: minerals from the seabed turned them dark over millions of years';

// ---------------------------------------------------------------- hitchhikers
// need: [what, how many] of the guide's progress ('creatures', 'teeth', 'photos'); none: free
export const HITCHHIKERS = [
  { id: 'sprig', name: 'Sargassum sprig', latin: 'Sargassum fluitans', need: null, where: 'Caught on her shell',
    line: 'The golden weed young turtles ride for years. A sprig of it has caught on her shell' },
  { id: 'crab', name: 'Columbus crab', latin: 'Planes minutus', need: ['creatures', 5], where: 'Rides by her tail', earned: 'New for her: a Columbus crab that rides by her tail',
    line: "A thumbnail of a crab that lives by a loggerhead's tail and cleans her shell. Columbus is said to have seen them on drifting weed in 1492" },
  { id: 'barnacles', name: 'Goose barnacles', latin: 'Lepas anatifera', need: ['teeth', 3], where: 'Rooted on her shell', earned: 'New for her: goose barnacles for her shell',
    line: 'They ride anything that drifts: logs, bottles, turtles. People once believed geese hatched from them' },
  { id: 'remora', name: 'Remora', latin: 'Echeneis naucrates', need: ['photos', 10], where: 'Under her, at sea only', earned: 'New for her: a remora that swims under her',
    line: 'The fin on its head has become a suction plate. It rides for nothing and eats the scraps' },
];
export const NEED_TEXT = { creatures: (n) => `Meet ${n} creatures`, teeth: (n) => `Find ${n} shark teeth`, photos: (n) => `Keep ${n} photographs` };

export const byId = (list) => Object.fromEntries(list.map((e) => [e.id, e]));
