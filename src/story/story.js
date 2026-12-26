// All words in the game. The narrator is the wind. It does not say so until the end of the first track.
// Day numbers are not written down here: they follow from the order of play (src/stages/order.js).
import { ORDER, ROOSTS, ROOST_EVERY } from '../stages/order.js';

const FIRST = { beginner: 15, advanced: 15 + ORDER.beginner.length, expert: 15 + ORDER.beginner.length + ORDER.advanced.length };
const span = (t) => [FIRST[t], FIRST[t] + ORDER[t].length - 1];

export const TRACKS = {
  beginner: { id: 'beginner', name: 'The Calm', level: 'Beginner', world: 'estuary', days: span('beginner'), blurb: 'Ten days along a drowned coast. Broad stone to begin with, and curbs that stop once you have come to rely on them.' },
  advanced: { id: 'advanced', name: 'The Long Ground', level: 'Advanced', world: 'canyon', days: span('advanced'), blurb: 'Twenty days through red rock country. Edges without curbs, floors that turn, and several that will not wait.' },
  expert: { id: 'expert', name: 'The Standing Storm', level: 'Expert', world: 'storm', days: span('expert'), blurb: 'Thirty days up a hurricane that stopped mid-turn. Ice, gusts, and paths no wider than the glass.' },
};

/** Per stage: its name, the line shown over the fly-by, and the line for the bell. For a roost: the line on leaving. */
const WORDS = {
  slipway: { name: 'Slipway', line: 'The fifteenth day, and still no wind. The kingfisher has rolled off her shelf. A lighthouse shelf is level. This morning it was not.', bell: 'One bell. Small, but it carried.' },
  'long-jetty': { name: 'The Long Jetty', line: 'The gale tore this jetty up and never put it down. It hangs where it was let go. Oda calls from the shore. The bird does not look back.', bell: 'The mooring bell, silent since the first.' },
  'low-water': { name: 'Low Water', line: 'No wind, so no waves. No waves, so the tide comes in like a held breath and goes out like the same one.', bell: 'A ring went out across the water, and kept going.' },
  ferry: { name: 'The Ferry', line: 'Two harbor ferries still cross. Nobody is aboard. I think they are doing it out of habit.', bell: 'The ferries did not stop for it.' },
  capstan: { name: 'Capstan', line: 'Her wing is splinted with a match and sail thread. Oda does good work. She has had a great deal of practice this winter.', bell: 'The capstan slowed to listen.' },
  spillway: { name: 'Spillway', line: 'The harbor overflow. When the sea was too much it went out this way, quickly, without anyone having to decide.', bell: 'It ran down the stone the way water used to.' },
  'bell-rocks': { name: 'Bell Rocks', line: 'There is a gray goose on every rock, looking south. They came down when the air stopped holding them. They have begun to walk.', bell: 'Forty geese lifted their heads.' },
  'tide-gates': { name: 'Tide Gates', line: 'These gates let the tide in and then stop it leaving. They still open and close. There has not been a boat to keep afloat in here for three weeks.', bell: 'The gates went on. They have their own arrangements.' },
  breakwater: { name: 'Breakwater', line: 'Here is the last wave, still broken over the wall. You can roll underneath it. I would rather you were quick.', bell: 'One drop fell. Then the wave held again.' },
  'sallow-light': { name: 'Sallow Light', line: 'Around the tower and up. Oda is at the top, holding the lamp door open. She is not looking at the bird. She is looking at the ground, which is leaning.', bell: 'The great bell. They will have heard it inland.' },

  // roosts on the way
  'reed-bed': { name: 'Reed Bed', line: 'Forty thousand starlings slept here. They left on foot and in a hurry, and nobody tidied up.', bell: 'Fifty of these keep a float off the bottom. Oda says so, and she mends them.' },

  'dry-harbor': { name: 'Dry Harbor', line: 'This was a sea once. It has the manners of one: long swells, and nothing to hold on to.', bell: 'A bell in a desert. Someone was hopeful.' },
  switchback: { name: 'Switchback', line: 'The dust I raised on my last crossing is still up. You can see every turn I took.', bell: 'The dust shivered.' },
  'cattle-grid': { name: 'Cattle Grid', line: 'Cattle will not cross a grid. They look at the gaps. You should look at the bars.', bell: 'A cow answered. She sounded relieved.' },
  'swallow-holes': { name: 'Swallow Holes', line: 'The swallows are on foot. Eighteen grams each, nine thousand kilometers to go. They are managing about four a day.', bell: 'They ran the last few yards to hear it.' },
  'goat-path': { name: 'Goat Path', line: 'Goats made this path. Goats do not fall, so nobody ever thought about the edge.', bell: 'Somewhere above us a goat was not impressed.' },
  mill: { name: 'The Mill', line: 'A windmill, turning. Not my doing. It has simply not been told.', bell: 'It has been told now.' },
  'slack-bridge': { name: 'Slack Bridge', line: 'I crossed this one often. I used to play it like a string.', bell: 'That was nearly the old note.' },
  'salt-pans': { name: 'Salt Pans', line: 'They let the sea in here and waited for me to dry it. I was good at that. The crust is about as thick as an excuse.', bell: 'The crust rang too, and then it broke.' },
  slot: { name: 'The Slot', line: 'Ten thousand years of me went into this canyon. I am told it is beautiful. I was only trying to get through.', bell: 'It ran the whole length of the rock and came back.' },
  'ore-line': { name: 'Ore Line', line: 'The mine closed before I stopped. The cars have not heard about either.', bell: 'End of the shift. The cars went round again.' },
  'nine-minutes': { name: 'Nine Minutes', line: 'The Annick had four aboard. From the first gust to the last of her mast was nine minutes. I have gone over each of them.', bell: 'Tam Marrin rang one like it every night, coming in.' },
  'drum-stair': { name: 'Drum Stair', line: 'Roll against one of these at its own speed and you stay exactly where you are. I can tell you it is not restful.', bell: 'Each drum took the note and passed it down.' },
  'pendulum-field': { name: 'Pendulum Field', line: 'Things that swing will stop unless something pushes them. I have been hoping to be one of those.', bell: 'Still swinging. So.' },
  'balancing-rock': { name: 'Balancing Rock', line: 'Every one of these stands on a point the size of a coin. I went round them for ten thousand years. Carefully, as it turns out.', bell: 'Nothing fell. I was listening for it.' },
  'dust-devils': { name: 'Dust Devils', line: 'A few small ones kept going when I stopped. I do not know who they think they work for.', bell: 'They bowed. It may have been the ground.' },
  'threshing-floor': { name: 'Threshing Floor', line: 'She holds the bad wing out now, a little further each morning, and folds it, and looks pleased with herself.', bell: 'She rang that one before I was ready.' },
  viaduct: { name: 'The Viaduct', line: 'The seven-forty used to cross here, and I used to lean on it for company. Mind the gaps.', bell: 'On time, for what that is worth.' },
  turnstiles: { name: 'Turnstiles', line: 'One at a time, says the sign. There is one of you, so that is all right.', bell: 'The arms clicked round once more, counting you.' },
  hoodoos: { name: 'Hoodoos', line: 'Rain makes these and then takes them away again. Watch for long enough and it looks like breathing.', bell: 'They all stood a little taller.' },
  'kite-stair': { name: 'Kite Stair', line: 'Children flew kites from the top step. The kites are still there. The string goes straight up and does not move.', bell: 'All the kites leaned, once, the same way.' },

  // roosts on the way
  dovecote: { name: 'Dovecote', line: 'Nine hundred holes and a dove for each. They are all out walking. They will not miss a few.', bell: 'She has put them where she can see them.' },
  thermals: { name: 'Thermals', line: 'Warm air goes up by itself. It was doing that before there was any of me. Go and stand in it.', bell: 'She held the good wing out the whole way. The other one was thinking about it.' },
  'owl-barn': { name: 'Owl Barn', line: 'There is an owl in here somewhere, asleep. She can hear a mouse think, and has decided you are not one. The floor is straw. It gives back most of what lands on it.', bell: 'Somewhere above, one eye opened. Then it closed again.' },

  cloudline: { name: 'Cloudline', line: 'Above this there is no more ground to lean, only what I was carrying when I stopped. It is narrow. I was not thinking about paths.', bell: 'So there are bells up here too. I brought them. I am sorry.' },
  slates: { name: 'Slates', line: 'The chapel roof, nearly in one piece. I remember noticing that it was loose.', bell: 'There is still half a hymn in that one.' },
  piano: { name: 'The Piano', line: 'I still play it. I only ever knew the one scale.', bell: 'That was in the right key. I was surprised as well.' },
  'held-breath': { name: 'Held Breath', line: 'That push at your side is me. More of me than there was. I cannot always tell which way it will go.', bell: 'Better. Do not trust it yet.' },
  tideworks: { name: 'Tideworks', line: 'The inside of the harbor clock. I had it off the tower and halfway to the moon.', bell: 'It struck forty-nine. It was never meant to.' },
  'black-ice': { name: 'Black Ice', line: 'The rain was on its way down. It set where it lay.', bell: 'It cracked from one end to the other, and held.' },
  rigging: { name: 'Rigging', line: 'All of a ship\'s rigging, and no ship. The ship had the sense to let go of it.', bell: 'Eight bells is the end of the watch. That was one.' },
  needle: { name: 'Needle', line: 'She has stopped looking down. I have not.', bell: 'Not one foot wrong. She has four toes on each and did not use them.' },
  weathervane: { name: 'Weathervane', line: 'People put these on roofs to see which way I was going. I used to look at them to find out.', bell: 'It is pointing at you now.' },
  anvil: { name: 'Anvil', line: 'Where the thunder was made. The hammers were raised when I let go, and they have been waiting to finish.', bell: 'There. That is what it sounds like from underneath.' },
  glasshouse: { name: 'The Glasshouse', line: 'Somebody grew lemons in here. The iron will hold you. The glass would like to, but it will not.', bell: 'Every pane sang the same note. Then there were fewer panes.' },
  updraft: { name: 'Updraft', line: 'She took the splint off herself this morning. I can lift her now, glass and all. Not far, and I would like us both to be careful.', bell: 'She opened both wings on the way up.' },
  'spiral-stair': { name: 'Spiral Stair', line: 'A lighthouse stair without its lighthouse. Not hers. I checked.', bell: 'Round, and down, and out at the bottom.' },
  hailstones: { name: 'Hailstones', line: 'Every stone of it, hanging. I counted them once so as not to count something else.', bell: 'A few of them fell. It sounded like applause, or roofs.' },
  carousel: { name: 'Carousel', line: 'It had been packed up for the winter, and I unpacked it. It has gone round ever since with nobody on it. Now there is somebody.', bell: 'The organ managed half a bar.' },
  carillon: { name: 'Carillon', line: 'Bells from every tower between here and the coast. I left the towers. I would like that noted.', bell: 'And one more.' },
  wheel: { name: 'The Wheel', line: 'This is the shape I make when I am at my worst. Seen from inside it is quite slow.', bell: 'The wheel moved. A finger width. I felt all of it.' },
  splinters: { name: 'Splinters', line: 'This was a pier. It went six hundred meters out to sea, and people walked to the end of it to look at me.', bell: 'I would have walked that far to hear it.' },
  'branch-line': { name: 'Branch Line', line: 'The branch line to the coast. I picked it up by one end.', bell: 'All change.' },
  'falling-weather': { name: 'Falling Weather', line: 'It is starting to come down. All of it. We cannot stop to be sorry on every step.', bell: 'Behind us it is raining. It has not done that in weeks.' },
  counterweight: { name: 'Counterweight', line: 'When one goes up, another comes down. I have thought about that more than is good for me.', bell: 'For a moment both sides weighed the same.' },
  crosswind: { name: 'Crosswind', line: 'Now I am on your left. Now I am on your right. I am not doing it to you. I am doing it, and you are there.', bell: 'You leaned before I did. That is how it is done.' },
  waterspout: { name: 'Waterspout', line: 'The sea came up to see what I was doing, and then I stopped doing it. Stay high. The middle goes all the way down.', bell: 'It went round eleven times before it found the way out.' },
  orrery: { name: 'Orrery', line: 'A clockmaker built this to show how everything goes round everything else. Then it went round me.', bell: 'Somewhere, something very large lined up with something very small.' },
  rain: { name: 'Rain', line: 'This part never stopped falling. It only slowed down, out of politeness. Climb.', bell: 'The next one down missed you by a yard. I had it by the corner.' },
  hairline: { name: 'Hairline', line: 'There is no trick to this one. There is only not falling off, for some time.', bell: 'I was holding my breath. It is most of what I have.' },
  mainspring: { name: 'Mainspring', line: 'Somebody wound this before I was a storm. It has been giving it back ever since, a little at a time. I had not thought of doing it that way.', bell: 'It ticked. That is how it starts.' },
  annick: { name: 'The Annick', line: 'This is the Annick. I picked her up afterward, every plank, and put her back the way she was. It is not the same as not having done it.', bell: 'That is the bell he rang. I kept it dry.' },
  eyewall: { name: 'Eyewall', line: 'On the other side of this wall is a piece of still air the size of a boat. I have been keeping it exactly as it was.', bell: 'Oda is ringing back. Listen. You can hear her from here.' },
  halcyon: { name: 'Halcyon', line: 'To start again I have to blow, and I only know one way to find out how hard. She is standing with both wings open. She has been ready for days.', bell: '' },

  // roosts on the way
  'wind-harp': { name: 'Wind Harp', line: 'I used to come through here at one particular speed, for the note. The best feathers caught high up on the sides.', bell: 'That was not the note. It was close.' },
  rookery: { name: 'Rookery', line: 'Rooks do not agree with anyone about anything. Expect to be passed from one to the next.', bell: 'They will be discussing it for weeks.' },
  murmuration: { name: 'Murmuration', line: 'This is what is left of a flock when you take out the birds. The feathers still know the way.', bell: 'The rest closed up the gap and went on.' },
  'snow-globe': { name: 'Snow Globe', line: 'It was on a windowsill. I only wanted to look at it.', bell: 'It has started to snow in there. It never did that when it was whole.' },
  chimney: { name: 'The Chimney', line: 'The brickworks went out years ago, but the draft never did. That is not me. It is only the difference between down there and up here.', bell: 'Soot to the eyebrows, both of us.' },
};

/** Everything with a name: { day, name, line, bell }. A roost has the number of the day it follows, and roost: true. */
export const DAYS = Object.fromEntries(Object.keys(ORDER).flatMap((t) => [
  ...ORDER[t].map((id, i) => [id, { day: FIRST[t] + i, ...WORDS[id] }]),
  ...ROOSTS[t].map((id, i) => [id, { day: FIRST[t] + (i + 1) * ROOST_EVERY - 1, roost: true, ...WORDS[id] }]),
]));

/**
 * Cutscenes. Each shot names what the camera sees; the director in src/game turns that into moves.
 * name: what the practice list calls it (the first and last of a track have none).
 * by: who says the lines ('wind' unless told; see SPEAKERS in speech.js), for the scene or for one shot. Words in double quotation marks are Oda's.
 * cue: a bird heard after the line, {text: how it is written, in brackets, call: what it sings, who: 'tansy' unless told, birds: which geese}.
 */
export const SCENES = {
  calmOpen: { by: 'narrator', world: 'estuary', mood: 0.1, title: true, shots: [
    { kind: 'vista', dur: 7.5, line: 'Every December the winds lie down for fourteen days, so the kingfishers can nest on a flat sea.' },
    { kind: 'debris', dur: 6.5, line: 'Sailors call them the halcyon days. They plan around them. On the fifteenth day the wind gets up again.' },
    { kind: 'water', dur: 5.5, line: 'This year the fifteenth day came, and it did not.' },
    { kind: 'ball', dur: 7.5, line: 'Oda Marrin keeps the light at Sallow Point. She found the kingfisher the morning after the last gale, with one wing the wrong way round.', cue: { text: 'Tansy calls', call: 'ask' } },
    { kind: 'bird', dur: 7, line: 'A bird will not lie still because you ask it to. So she put it in a net float, with a hatch, and a perch, and a good view.', cue: { text: 'Tansy scolds', call: 'scold' } },
    { kind: 'roll', dur: 6.5, line: 'She called it Tansy, set it on the shelf, and went up to see to the lamp. And the shelf leaned.' },
  ] },
  calmLamp: { by: 'narrator', name: 'Four o\'clock', world: 'estuary', mood: 0.7, shots: [
    { kind: 'vista', dur: 7, line: 'Oda lights the lamp at four. There has not been a ship in three weeks. She keeps the hours all the same.' },
    { kind: 'bell', dur: 6.5, line: 'There are two hooks by her door. One of them has had the same coat on it since November.' },
    { kind: 'bird', dur: 7, line: 'When the glass leans, the bird leans. I have been trying to see which of them starts it.', cue: { text: 'Tansy calls', call: 'call' } },
  ] },
  calmEnd: { by: 'narrator', world: 'estuary', mood: 1, shots: [
    { kind: 'bell', dur: 6, line: 'They heard the great bell nine miles inland. Oda stood with her hand on the bronze until it stopped.' },
    { kind: 'ball', dur: 6.5, line: 'Then she looked at the ground, and at the water lying tilted in her cup, and she said: "Is that you?"' },
    { kind: 'bird', dur: 6, line: 'I have let you think I was her. It was easier.', cue: { text: 'Tansy calls, softly', call: 'soft' } },
    { kind: 'wake', dur: 8, line: 'I am what is left of the wind. There is not much. I cannot lift a bird. But I can lean on the world a little, and things will roll.', by: 'wind' },
  ] },
  groundOpen: { world: 'canyon', mood: 0, shots: [
    { kind: 'vista', dur: 7, line: 'The rest of me is in the south, above the red country, where I put it down.' },
    { kind: 'debris', dur: 6.5, line: 'You could walk there by the dust. It has not settled. It has nothing to settle with.' },
    { kind: 'roll', dur: 7, line: 'Oda tied a sprig of yellow tansy to the hatch and set the float on the road. "Go and fetch it, then," she said. She did not say which of us she meant.' },
  ] },
  groundRoad: { name: 'A finger up', world: 'canyon', mood: 0.18, shots: [
    { kind: 'vista', dur: 7, line: 'They have heard the bells inland. People come out of their houses and stand in the road with one wet finger up.' },
    { kind: 'debris', dur: 6.5, line: 'Then they put it away again. They are very polite about it.' },
    { kind: 'roll', dur: 7, line: 'A float comes through with a bird in it, uphill, on a day with no wind. Nobody asks. They take off their hats, in case.' },
  ] },
  groundFour: { name: 'A quarter past', world: 'canyon', mood: 0.565, shots: [
    { kind: 'vista', dur: 7.5, line: 'Oda rings the bell at Sallow Point once a day, at four. It is two hundred miles. It gets to us at about a quarter past.' },
    { kind: 'bell', dur: 7, line: 'It is not for us. He was always late, and she used to ring so that he would know she had noticed.' },
    { kind: 'ball', dur: 6.5, line: 'Tansy stops to listen. So I stop.' },
  ] },
  groundEnd: { world: 'canyon', mood: 1, shots: [
    { kind: 'vista', dur: 6.5, line: 'You will have worked out by now that I did not run out.' },
    { kind: 'debris', dur: 7.5, line: 'There was a boat, and I was in one of my tempers, and there were four people in it. One was the keeper\'s brother. It took nine minutes.' },
    { kind: 'ball', dur: 6.5, line: 'Afterward I thought: if I do not move, I cannot do that again. So I stopped. I did not think about the geese.' },
    { kind: 'wake', dur: 7, line: 'The storm is where I left it. It has been standing up there for six weeks with its arm raised.' },
  ] },
  stormOpen: { world: 'storm', mood: 0, shots: [
    { kind: 'vista', dur: 7, line: 'There. It is bigger than I remember. I suppose I only ever saw it from the middle.' },
    { kind: 'debris', dur: 6.5, line: 'Slates, bells, half a harbor. A piano. I had forgotten the piano.' },
    { kind: 'bird', dur: 6.5, line: 'She could have stayed with Oda, by the stove. I did not ask her to come. I only leaned, and she ran.', cue: { text: 'Tansy calls', call: 'sing' } },
  ] },
  stormThings: { name: 'Lost property', world: 'storm', mood: 0.17, shots: [
    { kind: 'debris', dur: 7.5, line: 'All of this was somebody\'s. There is a front door with a number on it. There are eleven left boots.' },
    { kind: 'ball', dur: 6, line: 'I used to think of it as weather.' },
    { kind: 'bird', dur: 7, line: 'She has started to sit on whichever side of the glass is nearest the thing I am looking at.', cue: { text: 'Tansy calls, softly', call: 'soft' } },
  ] },
  stormGeese: { name: 'The geese', world: 'storm', mood: 0.52, geese: { yaw: 0, scale: 1.3, birds: [{ at: [-1.9, 0.05, -13.4], pose: 'stand', yaw: 20 }, { at: [-0.6, 0.05, -14.9], pose: 'alert', yaw: -35 }, { at: [0.9, 0.05, -13.7], pose: 'sit', yaw: 8 }, { at: [2.4, 0.05, -14.6], pose: 'stand', yaw: 60 }, { at: [2.9, 0.05, -16.6], pose: 'graze', yaw: -15 }, { at: [-2.6, 0.05, -15.9], pose: 'stand', yaw: 80 }, { at: [-1.4, 0.05, -17.2], pose: 'tuck', yaw: 160 }, { at: [1.3, 0.05, -17], pose: 'alert', yaw: 25 }, { at: [1.4, 0.05, -8.9], pose: 'stand', yaw: -10 }, { at: [-1, 0.05, -9.9], pose: 'one', yaw: 15 }] }, shots: [
    { kind: 'vista', dur: 7.5, line: 'The geese have reached the foot of the storm. They walked. It took them forty-four days.', cue: { text: 'The geese murmur', who: 'geese', call: 'murmur', birds: [0, 1, 3, 0, 5] } },
    { kind: 'debris', dur: 6.5, line: 'They are not asking for anything. They have only got to where the walking stops.' },
    { kind: 'wake', dur: 7.5, line: 'If I came down they could go up. I had not looked at it from that side.' },
  ] },
  stormSinging: { name: 'The seventh minute', world: 'storm', mood: 0.85, shots: [
    { kind: 'vista', dur: 7, line: 'There are five days left, and I know what is in each of them. I put it there.' },
    { kind: 'debris', dur: 7.5, line: 'He was singing when I came up behind him. People do, in boats. He got as far as the second verse.' },
    { kind: 'bird', dur: 7, line: 'I have not decided whether to tell her. I think she would want to know which song.', cue: { text: 'Tansy calls', call: 'ask' } },
  ] },
  stormEnd: { world: 'storm', mood: 1, shots: [
    { kind: 'ball', dur: 6, line: 'So I blew.' },
    { kind: 'shatter', dur: 7, line: '' },
    { kind: 'fly', dur: 9, line: 'It turns out you can do it gently. Nobody had told me. I do not think I had asked.', cue: { text: 'Tansy sings', call: 'sing' } },
    { kind: 'wake', dur: 8, line: 'The storm came down as rain, over four counties, for most of a week. The geese went up through it like a page turning.', cue: { text: 'Geese, going over', who: 'geese', call: 'passing' } },
    { kind: 'vista', dur: 8, line: 'At Sallow Point the first thing I did was ring the bell by the door, once, the way he used to, coming in.' },
    { kind: 'title', dur: 6, line: 'She came out and stood in it for a long time. It was a southwesterly. Force three. Good drying weather.' },
  ] },
};
/** The scene before the first day and the one after the last. */
export const STORY_ORDER = { beginner: ['calmOpen', 'calmEnd'], advanced: ['groundOpen', 'groundEnd'], expert: ['stormOpen', 'stormEnd'] };
/** Scenes on the way: scene -> the day it follows. When there is a roost there too, the roost comes first. */
export const ON_THE_WAY = {
  beginner: { calmLamp: 'bell-rocks' },
  advanced: { groundRoad: 'goat-path', groundFour: 'dust-devils' },
  expert: { stormThings: 'tideworks', stormGeese: 'carousel', stormSinging: 'rain' },
};

export const CREDITS = [
  ['Super Bird Ball', ''],
  ['Tansy', 'a common kingfisher, Alcedo atthis'],
  ['Oda Marrin', 'keeper of Sallow Light'],
  ['The wind', 'you'],
  ['', 'Every stone, feather, cloud and sound was made by code in your browser. No recordings, and no photographs but the ones the game took of itself for the practice list.'],
  ['', 'The halcyon days are real, in the sense that the Greeks believed in them: seven days on either side of the winter solstice, when the kingfisher nests and the sea lies flat.'],
];
