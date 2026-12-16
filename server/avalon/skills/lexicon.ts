/** Hand-written English lexicon for Ava. Entries match the training data's conventions. */
const pairs = (table: string) => table.split(",").map(p => p.trim().split(":").map(s => s.trim()) as [string, string]);

/** word → synonyms; the first is the preferred answer. */
export const SYNONYMS: Record<string, string[]> = Object.fromEntries(
  [
    "tiny:minuscule,small,little", "brave:courageous,bold,fearless", "rich:wealthy,affluent,prosperous", "begin:start,commence", "smart:intelligent,clever,bright",
    "angry:furious,mad,irate", "big:large,huge,enormous", "silent:quiet,still,mute", "quick:rapid,fast,swift", "tired:weary,exhausted,sleepy",
    "small:little,tiny,minor", "fast:quick,rapid,speedy", "happy:glad,joyful,cheerful", "sad:unhappy,sorrowful,gloomy", "buy:purchase,acquire",
    "end:finish,conclude", "help:assist,aid", "hard:difficult,tough,challenging", "easy:simple,effortless", "old:ancient,aged,elderly",
    "new:novel,fresh,modern", "pretty:beautiful,lovely,attractive", "ugly:unattractive,hideous", "scared:afraid,frightened,fearful", "funny:amusing,humorous,comical",
    "strange:odd,peculiar,unusual", "shout:yell,scream,holler", "look:glance,gaze,peer", "walk:stroll,wander", "talk:speak,converse",
    "say:state,declare", "tell:inform,notify", "idea:notion,concept,thought", "job:occupation,profession,career", "enemy:foe,adversary,opponent",
    "friend:companion,ally,buddy", "start:begin,commence", "stop:halt,cease", "keep:retain,hold", "choose:select,pick",
    "show:display,exhibit,reveal", "hurry:rush,hasten", "boring:dull,tedious,monotonous", "important:significant,crucial,vital", "clean:spotless,pristine,tidy",
    "dirty:filthy,grimy,soiled", "cold:chilly,freezing,frigid", "hot:scorching,sweltering,boiling", "weird:strange,bizarre,odd", "calm:peaceful,tranquil,serene",
    "huge:enormous,gigantic,immense", "kind:generous,gentle,caring", "mean:unkind,cruel,nasty", "wrong:incorrect,mistaken,false", "right:correct,accurate,proper",
    "rude:impolite,discourteous", "polite:courteous,respectful", "famous:well-known,renowned,celebrated", "ill:sick,unwell,ailing", "glad:happy,pleased,delighted",
    "close:near,nearby", "far:distant,remote", "empty:vacant,hollow,bare", "full:packed,crowded,stuffed", "loud:noisy,deafening", "quiet:silent,hushed,peaceful",
    "angry:furious,mad,irate", "clever:smart,intelligent,witty", "brave:courageous,bold,fearless", "danger:peril,hazard,risk", "complete:finish,whole,entire",
  ].map(row => { const [k, v] = row.split(":"); return [k, v.split(",")]; }),
);

const OPPOSITE_PAIRS = pairs(
  "big:small, happy:sad, hot:cold, up:down, fast:slow, hard:soft, early:late, full:empty, strong:weak, open:close, young:old, rich:poor, wet:dry, good:bad, love:hate, " +
  "light:dark, day:night, in:out, black:white, tall:short, long:short, thick:thin, wide:narrow, deep:shallow, high:low, heavy:light, loud:quiet, clean:dirty, " +
  "easy:difficult, new:old, brave:cowardly, kind:cruel, true:false, right:wrong, push:pull, win:lose, buy:sell, give:take, come:go, arrive:depart, start:finish, " +
  "begin:end, always:never, before:after, above:below, inside:outside, front:back, north:south, east:west, left:right, hungry:full, awake:asleep, alive:dead, " +
  "ancient:modern, generous:stingy, polite:rude, optimist:pessimist, accept:reject, increase:decrease, expand:contract, remember:forget, succeed:fail, " +
  "victory:defeat, present:absent, present:past, maximum:minimum, none:all, sweet:sour, smooth:rough, safe:dangerous, simple:complex, cheap:expensive, " +
  "public:private, add:subtract, multiply:divide, ascend:descend, import:export, guilty:innocent, visible:invisible, possible:impossible, polite:impolite, " +
  "real:fake, same:different, sharp:dull, healthy:sick, noisy:quiet, bright:dim, happy:unhappy, careful:careless, patient:impatient, lazy:industrious",
);
export const OPPOSITES: Record<string, string> = {};
for (const [a, b] of OPPOSITE_PAIRS) { OPPOSITES[a] ??= b; OPPOSITES[b] ??= a; }

/** Short dictionary definitions (lowercase phrases, like the training data). */
export const DEFINITIONS: Record<string, string> = {
  altruistic: "selflessly concerned for the wellbeing of others", ubiquitous: "present or found everywhere", candid: "truthful and straightforward",
  meticulous: "showing great attention to detail", ambiguous: "open to more than one interpretation", benevolent: "well meaning and kindly",
  resilient: "able to recover quickly from difficulties", verbose: "using more words than needed", pragmatic: "dealing with things sensibly and realistically",
  ephemeral: "lasting a very short time",
  eloquent: "fluent and persuasive in speaking or writing", frugal: "careful with money and avoiding waste", lucid: "clearly expressed and easy to understand",
  obsolete: "no longer produced or used; out of date", tenacious: "holding firmly to a goal; persistent", trivial: "of little value or importance",
  vivid: "producing strong, clear images in the mind", gregarious: "fond of company; sociable", scarce: "insufficient for the demand; in short supply",
  abundant: "existing in large quantities; plentiful", arduous: "involving great effort; difficult and tiring", candor: "the quality of being open and honest",
  concise: "giving a lot of information clearly in few words", diligent: "showing careful and persistent effort", empathy: "the ability to understand and share another's feelings",
  fastidious: "very attentive to accuracy and detail", gullible: "easily persuaded to believe something", humble: "having a modest view of one's own importance",
  impartial: "treating all sides equally; fair", inevitable: "certain to happen; unavoidable", jovial: "cheerful and friendly", keen: "eager or enthusiastic",
  lethargic: "sluggish and lacking energy", mundane: "lacking interest or excitement; dull", nostalgia: "a sentimental longing for the past",
  obstinate: "stubbornly refusing to change one's mind", optimistic: "hopeful and confident about the future", pessimistic: "tending to expect the worst",
  plausible: "seeming reasonable or probable", prudent: "acting with care and thought for the future", reluctant: "unwilling and hesitant",
  serene: "calm, peaceful, and untroubled", skeptical: "not easily convinced; doubtful", spontaneous: "done on impulse without planning",
  superfluous: "unnecessary, especially through being more than enough", surreptitious: "kept secret, especially because it would not be approved of",
  vague: "not clearly expressed or defined", wary: "feeling or showing caution about possible dangers", zealous: "having great energy or enthusiasm for a cause",
  ambivalent: "having mixed feelings about something", apathy: "lack of interest, enthusiasm, or concern", belligerent: "hostile and aggressive",
  cacophony: "a harsh mixture of loud sounds", conundrum: "a confusing or difficult problem", debacle: "a sudden and ignominious failure",
  deleterious: "causing harm or damage", enigma: "a person or thing that is mysterious and difficult to understand", exacerbate: "to make a problem or bad situation worse",
  facetious: "treating serious issues with inappropriate humor", frivolous: "not having any serious purpose or value", gratuitous: "done without good reason; unnecessary",
  hypothesis: "a proposed explanation made on limited evidence as a starting point for investigation", idiosyncrasy: "a mode of behavior peculiar to an individual",
  juxtapose: "to place side by side to compare or contrast", laconic: "using very few words", magnanimous: "generous or forgiving, especially toward a rival",
  nonchalant: "casually calm and relaxed", ostentatious: "designed to impress or attract notice", paradox: "a statement that seems contradictory but may be true",
  quixotic: "extremely idealistic and unrealistic", redundant: "no longer needed or useful; superfluous", scrutinize: "to examine or inspect closely",
  tangible: "able to be touched; real and concrete", unanimous: "fully in agreement", volatile: "liable to change rapidly or unpredictably",
  whimsical: "playfully quaint or fanciful", benign: "gentle and kindly; not harmful", brevity: "concise and exact use of words; shortness",
  catalyst: "a person or thing that causes change", coherent: "logical and consistent", compassion: "sympathetic concern for the suffering of others",
  democracy: "a system of government by the whole population, usually through elected representatives", ecosystem: "a community of living things interacting with their environment",
  empirical: "based on observation or experience rather than theory", ethics: "moral principles that govern behavior", inflation: "a general rise in prices and fall in the value of money",
  metaphor: "a figure of speech that describes something as being something else", photosynthesis: "the process by which plants use sunlight to make food from carbon dioxide and water",
  algorithm: "a step-by-step procedure for solving a problem", variable: "a named value that can change", democracy_: "",
};
delete DEFINITIONS.democracy_;

export const IRREGULAR_PAST: Record<string, string> = Object.fromEntries(
  pairs(
    "go:went, see:saw, eat:ate, swim:swam, take:took, give:gave, begin:began, break:broke, run:ran, write:wrote, buy:bought, think:thought, bring:brought, drink:drank, sing:sang, " +
    "teach:taught, catch:caught, fly:flew, know:knew, tell:told, make:made, grow:grew, come:came, do:did, have:had, be:was, say:said, get:got, find:found, " +
    "sit:sat, stand:stood, speak:spoke, choose:chose, drive:drove, ride:rode, rise:rose, fall:fell, feel:felt, keep:kept, leave:left, lose:lost, meet:met, pay:paid, " +
    "read:read, send:sent, sleep:slept, spend:spent, win:won, wear:wore, steal:stole, throw:threw, draw:drew, forget:forgot, hide:hid, hold:held, lead:led, " +
    "lend:lent, let:let, put:put, set:set, cut:cut, hit:hit, hurt:hurt, shut:shut, cost:cost, quit:quit, build:built, burn:burnt, deal:dealt, dig:dug, " +
    "feed:fed, fight:fought, hang:hung, hear:heard, lay:laid, mean:meant, seek:sought, sell:sold, shake:shook, shoot:shot, shine:shone, sink:sank, slide:slid, " +
    "spin:spun, spread:spread, swear:swore, sweep:swept, swing:swung, tear:tore, understand:understood, wake:woke, weave:wove, wind:wound, bite:bit, blow:blew, " +
    "bend:bent, bet:bet, bind:bound, bleed:bled, breed:bred, creep:crept, freeze:froze, forgive:forgave, light:lit, overcome:overcame, ring:rang, show:showed, " +
    "strike:struck, swell:swelled, undo:undid, withdraw:withdrew, lie:lay, dream:dreamt, learn:learned, mistake:mistook, become:became, beat:beat, prove:proved",
  ),
);
export const IRREGULAR_PARTICIPLE: Record<string, string> = Object.fromEntries(
  pairs(
    "go:gone, see:seen, eat:eaten, swim:swum, take:taken, give:given, begin:begun, break:broken, run:run, write:written, drink:drunk, sing:sung, fly:flown, know:known, " +
    "grow:grown, come:come, do:done, be:been, speak:spoken, choose:chosen, drive:driven, ride:ridden, rise:risen, fall:fallen, wear:worn, steal:stolen, throw:thrown, " +
    "draw:drawn, forget:forgotten, hide:hidden, shake:shaken, tear:torn, wake:woken, blow:blown, freeze:frozen, bite:bitten, show:shown, ring:rung, sink:sunk",
  ),
);

export const IRREGULAR_PLURAL: Record<string, string> = Object.fromEntries(
  pairs(
    "mouse:mice, foot:feet, tooth:teeth, man:men, woman:women, child:children, person:people, goose:geese, ox:oxen, louse:lice, sheep:sheep, deer:deer, fish:fish, " +
    "moose:moose, series:series, species:species, aircraft:aircraft, cactus:cacti, fungus:fungi, nucleus:nuclei, radius:radii, alumnus:alumni, analysis:analyses, " +
    "crisis:crises, thesis:theses, diagnosis:diagnoses, hypothesis:hypotheses, phenomenon:phenomena, criterion:criteria, datum:data, medium:media, bacterium:bacteria, " +
    "appendix:appendices, index:indices, vertex:vertices, matrix:matrices, die:dice, tomato:tomatoes, potato:potatoes, hero:heroes, echo:echoes, piano:pianos, photo:photos, " +
    "knife:knives, wife:wives, life:lives, leaf:leaves, wolf:wolves, shelf:shelves, half:halves, loaf:loaves, calf:calves, thief:thieves, self:selves, elf:elves, scarf:scarves, " +
    "roof:roofs, chief:chiefs, belief:beliefs, cliff:cliffs, safe:safes",
  ),
);

export const DOUBLE_CONSONANT = new Set(["admit", "commit", "control", "occur", "prefer", "refer", "regret", "submit", "permit", "equip", "begin", "forget", "rebel", "compel", "propel", "patrol", "transfer", "defer", "incur", "recur"]);
